#!/usr/bin/env python3
"""Mechanical standards that no off-the-shelf linter covers. Run from ./check.

- noqa:         every `# noqa` in backend/ names a rule and gives a reason (`- why`);
                `# noqa: S101` is banned in production code (`backend/omen/`).
- terminology:  no hard-coded glossary terms in frontend string literals or JSX text
                (including lowercase multi-word prose); use resolveTerm()
                (frontend/src/terminology.ts). Opt out per line with `// term-ok: <reason>`.
- gitignore:    no source file under backend/omen/ or frontend/src/ may be gitignored.
- effects:      ratcheted per-file budget for `react-hooks/set-state-in-effect` suppressions.
- spoiler gate: no visibility/dm-only regexes outside `backend/omen/spoiler_gate.py`.
- route layer:  `backend/omen/main.py` may not import `omen.npc_context`, `litellm`, or `httpx`.
- hex colors:   no hard-coded `#RGB`/`#RRGGBB` hex colors in `frontend/src/**/*.tsx`;
                use design-system CSS tokens (`docs/ui-design-system.md`). Opt out with `// color-ok: <reason>`.
- file length:  no non-test source file may exceed MAX_LINES.
"""

from __future__ import annotations

import ast
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_LINES = 600
GLOSSARY = r"NPCs?|Campaigns?|Sessions?|Plot Threads?|Rulebooks?|Dungeon Master"
TERM_CAP_RE = re.compile(rf"\b({GLOSSARY})\b")
TERM_CI_RE = re.compile(rf"\b({GLOSSARY})\b", re.IGNORECASE)
INTERP_RE = re.compile(r"\$\{[^{}]*\}")
NOQA_RE = re.compile(r"#\s*noqa\b(?P<rest>.*)$")
S101_RE = re.compile(r"\bS101\b")
EFFECT_DISABLE_RE = re.compile(r"eslint-disable.*react-hooks/set-state-in-effect")
STRING_RE = re.compile(r"\"[^\"\n]*\"|'[^'\n]*'|`[^`\n]*`")
JSX_TEXT_RE = re.compile(r">([^<>{}\n]+)<|>([^<>{}\n]+)$|^\s*([A-Za-z][^<>{}=;()\"'`?:,\n]*)$")
HEX_COLOR_RE = re.compile(r"#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b")

RE_CALLS = frozenset(
    {
        "compile",
        "match",
        "search",
        "sub",
        "subn",
        "findall",
        "finditer",
        "fullmatch",
        "split",
    }
)
SPOILER_REGEX_MARKERS = ("dm-only", ":::", "npc:")
FORBIDDEN_ROUTE_IMPORTS = ("omen.npc_context", "litellm", "httpx")

# Temporary per-file debt budgets tied to open issues; ratchet down and remove as issues land.
NOQA_S101_DEBT: dict[str, int] = {
    "backend/omen/npc_context.py": 2,  # _text/_items allow-list invariants
}
EFFECT_SUPPRESSION_DEBT: dict[str, int] = {}
TERM_DEBT: set[tuple[str, str]] = set()


def py_files() -> list[Path]:
    return [
        p
        for p in (ROOT / "backend").rglob("*.py")
        if ".venv" not in p.parts and "__pycache__" not in p.parts
    ]


def tsx_files() -> list[Path]:
    src = ROOT / "frontend" / "src"
    return [
        p
        for p in src.rglob("*.ts*")
        if "__tests__" not in p.parts and p.name != "terminology.ts" and p.suffix in {".ts", ".tsx"}
    ]


def check_noqa(errors: list[str]) -> None:
    s101_counts: dict[str, int] = {}
    for path in py_files():
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            m = NOQA_RE.search(line)
            if not m:
                continue
            if not re.match(r":\s*[A-Z]+\d+(,\s*[A-Z]+\d+)*\s+-\s+\S", m["rest"]):
                errors.append(f"{rel}:{n}: noqa needs `: RULE - reason`")
            if rel.startswith("backend/omen/") and S101_RE.search(m["rest"]):
                s101_counts[rel] = s101_counts.get(rel, 0) + 1
                allowed = NOQA_S101_DEBT.get(rel, 0)
                if s101_counts[rel] > allowed:
                    errors.append(
                        f"{rel}:{n}: `# noqa: S101` is banned in production code;"
                        " raise an explicit error instead"
                    )
    for rel, allowed in NOQA_S101_DEBT.items():
        actual = s101_counts.get(rel, 0)
        if actual < allowed:
            errors.append(
                f"{rel}: `# noqa: S101` count dropped ({actual} < {allowed});"
                " tighten NOQA_S101_DEBT in scripts/check_standards.py"
            )


def literals(line: str, *, is_tsx: bool) -> list[str]:
    code = line.split("//")[0] if "http" not in line else line
    found: list[str] = []
    for raw in STRING_RE.findall(code):
        found.append(INTERP_RE.sub("", raw) if raw.startswith("`") else raw)
    if is_tsx:
        for m in JSX_TEXT_RE.finditer(re.sub(r"\{[^{}]*\}", " ", code)):
            found.append(m.group(1) or m.group(2) or m.group(3) or "")
    return found


def check_terminology(errors: list[str]) -> None:
    for path in tsx_files():
        rel = path.relative_to(ROOT).as_posix()
        is_tsx = path.suffix == ".tsx"
        for n, line in enumerate(path.read_text().splitlines(), 1):
            s = line.strip()
            if s.startswith(("import ", "//", "*", "/*")) or "term-ok:" in line:
                continue
            if "className" in s or ("aria-" in s and "label" not in s):
                s = re.sub(r"className=(\"[^\"]*\"|\{[^}]*\})", "", s)
            for lit in literals(s, is_tsx=is_tsx):
                inner = lit.strip().strip("\"'`")
                if (rel, inner) in TERM_DEBT:
                    continue
                if TERM_CAP_RE.search(inner) or (" " in inner and TERM_CI_RE.search(inner)):
                    errors.append(
                        f"{rel}:{n}: hard-coded term in {lit.strip()[:50]!r};"
                        " use resolveTerm() or add `// term-ok: reason`"
                    )
                    break


def check_gitignored_sources(errors: list[str]) -> None:
    sources = [
        *(
            p.relative_to(ROOT).as_posix()
            for p in (ROOT / "backend" / "omen").rglob("*.py")
            if "__pycache__" not in p.parts
        ),
        *(
            p.relative_to(ROOT).as_posix()
            for p in (ROOT / "frontend" / "src").rglob("*.ts*")
            if p.suffix in {".ts", ".tsx"}
        ),
    ]
    if not sources:
        return
    proc = subprocess.run(
        ["git", "check-ignore", "--stdin"],  # noqa: S607 - git is expected on PATH
        input="\n".join(sources) + "\n",
        text=True,
        capture_output=True,
        cwd=ROOT,
        check=False,
    )
    if proc.returncode not in (0, 1):
        errors.append(f"git check-ignore failed: {proc.stderr.strip()}")
        return
    for rel in sorted(line.strip() for line in proc.stdout.splitlines() if line.strip()):
        errors.append(
            f"{rel}: source file is gitignored (hides it from git and jscpd); fix .gitignore"
        )


def check_effect_suppressions(errors: list[str]) -> None:
    counts: dict[str, int] = {}
    for path in tsx_files():
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            if EFFECT_DISABLE_RE.search(line):
                counts[rel] = counts.get(rel, 0) + 1
                allowed = EFFECT_SUPPRESSION_DEBT.get(rel, 0)
                if counts[rel] > allowed:
                    errors.append(
                        f"{rel}:{n}: new `react-hooks/set-state-in-effect` suppression is forbidden;"
                        " use a key prop or derived state"
                    )
    for rel, allowed in EFFECT_SUPPRESSION_DEBT.items():
        actual = counts.get(rel, 0)
        if actual < allowed:
            errors.append(
                f"{rel}: `set-state-in-effect` suppression count dropped ({actual} < {allowed});"
                " tighten EFFECT_SUPPRESSION_DEBT in scripts/check_standards.py"
            )


def check_spoiler_gate_regexes(errors: list[str]) -> None:
    for path in (ROOT / "backend" / "omen").rglob("*.py"):
        if "__pycache__" in path.parts or path.name == "spoiler_gate.py":
            continue
        rel = path.relative_to(ROOT).as_posix()
        tree = ast.parse(path.read_text(), filename=rel)
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            func = node.func
            if not (
                isinstance(func, ast.Attribute)
                and isinstance(func.value, ast.Name)
                and func.value.id == "re"
                and func.attr in RE_CALLS
            ):
                continue
            if not node.args:
                continue
            pattern_arg = node.args[0]
            if isinstance(pattern_arg, ast.Constant) and isinstance(pattern_arg.value, str):
                lower = pattern_arg.value.lower()
                if any(marker in lower for marker in SPOILER_REGEX_MARKERS):
                    errors.append(
                        f"{rel}:{node.lineno}: visibility/dm-only regex outside spoiler_gate.py;"
                        " centralize in omen/spoiler_gate.py (ADR-0002)"
                    )


def check_route_imports(errors: list[str]) -> None:
    main_py = ROOT / "backend" / "omen" / "main.py"
    if not main_py.exists():
        return
    rel = main_py.relative_to(ROOT).as_posix()
    tree = ast.parse(main_py.read_text(), filename=rel)
    for node in ast.walk(tree):
        modules: list[str] = []
        if isinstance(node, ast.Import):
            modules = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules = [node.module]
        for mod in modules:
            if any(mod == bad or mod.startswith(f"{bad}.") for bad in FORBIDDEN_ROUTE_IMPORTS):
                errors.append(
                    f"{rel}:{node.lineno}: route layer must not import `{mod}`;"
                    " delegate to a domain module (e.g. omen.npc_turn)"
                )


def check_hardcoded_hex_colors(errors: list[str]) -> None:
    for path in tsx_files():
        if path.suffix != ".tsx" or path.name == "theme.ts":
            continue
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            s = line.strip()
            if s.startswith(("//", "*", "/*")) or "color-ok:" in line:
                continue
            code = line.split("//")[0] if "http" not in line else line
            for raw in STRING_RE.findall(code):
                if HEX_COLOR_RE.search(raw):
                    errors.append(
                        f"{rel}:{n}: hard-coded hex color in {raw!r};"
                        " use a theme CSS token or add `// color-ok: reason`"
                    )
                    break


def check_file_length(errors: list[str]) -> None:
    for path in [*py_files(), *tsx_files()]:
        if "tests" in path.parts:
            continue
        n = len(path.read_text().splitlines())
        if n > MAX_LINES:
            errors.append(
                f"{path.relative_to(ROOT).as_posix()}: {n} lines (> {MAX_LINES}); split the file"
            )


def main() -> int:
    errors: list[str] = []
    check_noqa(errors)
    check_terminology(errors)
    check_gitignored_sources(errors)
    check_effect_suppressions(errors)
    check_spoiler_gate_regexes(errors)
    check_route_imports(errors)
    check_hardcoded_hex_colors(errors)
    check_file_length(errors)
    for e in errors:
        print(e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
