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
- route layer:  `backend/omen/main.py` and `backend/omen/*_routes.py` may not import `omen.npc_context`, `litellm`, or `httpx`.
- hex colors:   no hard-coded `#RGB`/`#RRGGBB` hex colors in `frontend/src/**/*.tsx`;
                use design-system CSS tokens (`docs/ui-design-system.md`). Opt out with `// color-ok: <reason>`.
- css tokens:   every `var(--...)` in `frontend/src/**/*.{ts,tsx,css}` must be declared in `frontend/src/index.css`.
- radius:       no bare Tailwind `rounded`, `rounded-sm|md|lg|xl|2xl|3xl` in `frontend/src/**/*.tsx`;
                use `rounded-[var(--radius-sm)]` / `rounded-[var(--radius-md)]` (or `rounded-full` / `// radius-ok: <reason>`).
- grid 1fr:     no `grid-cols-[..._1fr]` without `minmax(0,1fr)` in `frontend/src/**/*.tsx`.
- theme colors: every custom semantic utility (`bg-surface`, `text-ink`, `border-rule`, etc.) used in `frontend/src/**/*.tsx`
                must have a matching `--color-*` declaration in `frontend/src/index.css`.
- env vars:     `frontend/src/` must not mention unprefixed `OLLAMA_BASE_URL`, `LOCAL_TTS_URL`, or `PIPER_MODEL` (must be `OMEN_`-prefixed).
- api mocks:    every `key: vi.fn()` inside `vi.mock("../api", ...)` must exist as an export of `frontend/src/api.ts`.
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
GLOSSARY = r"NPCs?|PCs?|Bestiary|Encounters?|Campaigns?|Sessions?|Quests?|Plot Threads?|Rulebooks?|Dungeon Master"
TERM_CAP_RE = re.compile(rf"\b({GLOSSARY})\b")
TERM_CI_RE = re.compile(rf"\b({GLOSSARY})\b", re.IGNORECASE)
INTERP_RE = re.compile(r"\$\{[^{}]*\}")
NOQA_RE = re.compile(r"#\s*noqa\b(?P<rest>.*)$")
S101_RE = re.compile(r"\bS101\b")
EFFECT_DISABLE_RE = re.compile(r"eslint-disable.*react-hooks/set-state-in-effect")
STRING_RE = re.compile(r"\"[^\"\n]*\"|'[^'\n]*'|`[^`\n]*`")
JSX_TEXT_RE = re.compile(
    r">([^<>{}\n]+)<|>([^<>{}\n]+)$|"
    r"^\s*([A-Za-z][^<>{}=;()\"'`?:,\n]*(?:\s+\([^<>{}=;()\"'`?:,\n]*\)[^<>{}=;()\"'`?:,\n]*)*)$"
)
HEX_COLOR_RE = re.compile(r"#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b")
CSS_TOKEN_DECL_RE = re.compile(r"(--[a-z0-9-]+)\s*:")
CSS_TOKEN_REF_RE = re.compile(r"var\(\s*(--[a-z0-9-]+)\b")
UNPREFIXED_ENV_RE = re.compile(r"(?<!OMEN_)\b(OLLAMA_BASE_URL|LOCAL_TTS_URL|PIPER_MODEL)\b")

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
        jsx_code = re.sub(r"=>|>=|->", "  ", re.sub(r"\{[^{}]*\}", " ", code))
        for m in JSX_TEXT_RE.finditer(jsx_code):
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
    omen_dir = ROOT / "backend" / "omen"
    route_files = [
        p for p in [omen_dir / "main.py", *sorted(omen_dir.glob("*_routes.py"))] if p.exists()
    ]
    for route_file in route_files:
        rel = route_file.relative_to(ROOT).as_posix()
        tree = ast.parse(route_file.read_text(), filename=rel)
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


def check_lucide_stroke_width(errors: list[str]) -> None:
    import_re = re.compile(r"import\s*\{([^}]+)\}\s*from\s*[\"']lucide-react[\"']")
    for path in tsx_files():
        if path.suffix != ".tsx":
            continue
        text = path.read_text()
        icons: set[str] = set()
        for m in import_re.finditer(text):
            for raw in m.group(1).split(","):
                name = raw.strip().split(" as ")[-1].strip()
                if name:
                    icons.add(name)
        if not icons:
            continue
        rel = path.relative_to(ROOT).as_posix()
        tag_re = re.compile(rf"<({'|'.join(sorted(icons))})\b([^>]*)>")
        for m in tag_re.finditer(text):
            attrs = m.group(2)
            if "strokeWidth=" in attrs or "stroke-ok:" in attrs:
                continue
            line_no = text.count("\n", 0, m.start()) + 1
            errors.append(
                f"{rel}:{line_no}: lucide-react icon <{m.group(1)}> must specify `strokeWidth`"
                " (e.g. `strokeWidth={1.5}` or `1.75`; see docs/ui-design-system.md)"
            )


def check_compose(errors: list[str]) -> None:
    compose = next(
        (p for p in (ROOT / "compose.yml", ROOT / "docker-compose.yml") if p.exists()),
        None,
    )
    if compose is None:
        return
    lines = compose.read_text().splitlines()
    in_backend = False
    in_env = False
    backend_env_vars: list[tuple[int, str]] = []
    current_service: str | None = None
    service_profiles: dict[str, list[str]] = {}
    service_ports: dict[str, list[tuple[int, str]]] = {}
    in_ports = False
    for idx, line in enumerate(lines, 1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = len(line) - len(line.lstrip())
        if indent == 2 and stripped.endswith(":"):
            current_service = stripped[:-1]
            service_profiles.setdefault(current_service, [])
            service_ports.setdefault(current_service, [])
            in_backend = current_service == "backend"
            in_env = False
            in_ports = False
            continue
        if indent == 4:
            in_env = in_backend and stripped == "environment:"
            in_ports = stripped == "ports:"
            if current_service and stripped.startswith("profiles:"):
                raw_p = stripped.split(":", 1)[1].strip().strip("[]")
                service_profiles[current_service] = [
                    p.strip().strip("\"'") for p in raw_p.split(",") if p.strip()
                ]
            continue
        if in_env and indent >= 6 and (":" in stripped or "=" in stripped):
            sep = "=" if stripped.startswith("-") and "=" in stripped else ":"
            var = stripped.split(sep, 1)[0].lstrip("- ").strip()
            if var.startswith("OMEN_"):
                backend_env_vars.append((idx, var))
        if in_ports and current_service and indent >= 6 and stripped.startswith("-"):
            port_spec = stripped.lstrip("- ").strip().strip("\"'")
            host_port = port_spec.split(":")[0]
            service_ports[current_service].append((idx, host_port))

    backend_code = "\n".join(p.read_text() for p in (ROOT / "backend" / "omen").rglob("*.py"))
    for idx, var in backend_env_vars:
        if var not in backend_code:
            errors.append(
                f"{compose.name}:{idx}: env var `{var}` is set on backend"
                " but never read in backend/omen/"
            )

    seen_unprofiled: dict[str, str] = {}
    for svc, ports in service_ports.items():
        if not service_profiles.get(svc):
            for _, hp in ports:
                seen_unprofiled[hp] = svc
    for svc, ports in service_ports.items():
        if service_profiles.get(svc):
            for idx, hp in ports:
                if hp in seen_unprofiled:
                    errors.append(
                        f"{compose.name}:{idx}: profiled service `{svc}` binds host port {hp}"
                        f" already bound by unprofiled service `{seen_unprofiled[hp]}`"
                    )


def check_css_tokens(errors: list[str]) -> None:
    index_css = ROOT / "frontend" / "src" / "index.css"
    if not index_css.exists():
        return
    declared = set(CSS_TOKEN_DECL_RE.findall(index_css.read_text()))
    src = ROOT / "frontend" / "src"
    for path in sorted(src.rglob("*")):
        if not path.is_file() or path.suffix not in {".ts", ".tsx", ".css"}:
            continue
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            for token in CSS_TOKEN_REF_RE.findall(line):
                if token not in declared:
                    errors.append(
                        f"{rel}:{n}: undefined CSS token `var({token})`;"
                        " declare it in frontend/src/index.css"
                    )


def check_unprefixed_env_vars(errors: list[str]) -> None:
    src = ROOT / "frontend" / "src"
    for path in sorted(src.rglob("*")):
        if not path.is_file() or path.suffix not in {".ts", ".tsx", ".css"}:
            continue
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            for var in UNPREFIXED_ENV_RE.findall(line):
                errors.append(f"{rel}:{n}: unprefixed env var `{var}`; use `OMEN_{var}`")


_HEADING_TERM_RE = re.compile(
    r"<h[1-6][^>]*>\s*(Adventure Rail|Bestiary|Encounters|Plot Threads|Quests|Rulebooks|Sessions)\s*</h[1-6]>"
)
_BARE_RADIUS_RE = re.compile(
    r'(?:(?<=[\s"\'`])|^)rounded(?:-(?:sm|md|lg|xl|2xl|3xl))?(?=(?:[\s"\'`]|$))'
)
_GRID_1FR_RE = re.compile(r"grid-cols-\[[^\]]*_1fr\]")
_SEMANTIC_THEME_UTIL_RE = re.compile(
    r"(?<![a-zA-Z0-9-])(?:bg|text|border)-(paper|surface-hover|surface|rule|ink-muted|ink-faint|ink|accent-soft|accent)(?![a-zA-Z0-9-])"
)


def check_hardcoded_radius(errors: list[str]) -> None:
    """Flag bare Tailwind rounded* classes that bypass --radius-sm / --radius-md."""
    for path in sorted(tsx_files()):
        if path.suffix != ".tsx":
            continue
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if "radius-ok:" in line or "className" not in line:
                continue
            m = _BARE_RADIUS_RE.search(line)
            if m:
                errors.append(
                    f"{rel}:{n}: hardcoded `{m.group(0)}`; use `rounded-[var(--radius-sm)]`"
                    " or `rounded-[var(--radius-md)]` (or `// radius-ok: <reason>`)"
                )


def check_grid_1fr_overflow(errors: list[str]) -> None:
    """Flag arbitrary grid-cols-[..._1fr] tracks that can blow out horizontally."""
    for path in sorted(tsx_files()):
        if path.suffix != ".tsx":
            continue
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            m = _GRID_1FR_RE.search(line)
            if m:
                errors.append(
                    f"{rel}:{n}: `{m.group(0)}` risks horizontal overflow; use `minmax(0,1fr)`"
                )


def check_theme_color_utilities(errors: list[str]) -> None:
    """Ensure custom semantic Tailwind color utilities are declared in index.css @theme."""
    index_css = ROOT / "frontend" / "src" / "index.css"
    if not index_css.exists():
        return
    declared = set(CSS_TOKEN_DECL_RE.findall(index_css.read_text(encoding="utf-8")))
    for path in sorted(tsx_files()):
        if path.suffix != ".tsx":
            continue
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            for name in _SEMANTIC_THEME_UTIL_RE.findall(line):
                token = f"--color-{name}"
                if token not in declared:
                    errors.append(
                        f"{rel}:{n}: semantic Tailwind utility uses undeclared `{token}`;"
                        " declare it in frontend/src/index.css @theme"
                    )


def check_hardcoded_canonical_terms(errors: list[str]) -> None:
    """Flag JSX headings that hardcode canonical terminology instead of using useTerms()."""
    src_dir = ROOT / "frontend" / "src"
    if not src_dir.exists():
        return
    for path in sorted(src_dir.rglob("*.tsx")):
        if "__tests__" in path.parts:
            continue
        text = path.read_text(encoding="utf-8")
        for m in _HEADING_TERM_RE.finditer(text):
            line = text.count("\n", 0, m.start()) + 1
            rel = path.relative_to(ROOT)
            errors.append(
                f"{rel}:{line}: hardcoded canonical heading '{m.group(1)}' — resolve via useTerms()."
            )


def _api_exports() -> set[str]:
    api_file = ROOT / "frontend" / "src" / "api.ts"
    if not api_file.exists():
        return set()
    text = api_file.read_text()
    exports: set[str] = set()
    exports.update(
        re.findall(r"\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+(\w+)", text)
    )
    for block in re.findall(r"\bexport\s*\{([^}]+)\}", text):
        for item in block.split(","):
            item = item.strip()
            if not item or item.startswith("type "):
                continue
            parts = item.split(" as ")
            exports.add(parts[-1].strip())
    for rel_mod in re.findall(r'\bexport\s+\*\s+from\s+["\'](\.[^"\']+)["\']', text):
        mod_path = (api_file.parent / f"{rel_mod}.ts").resolve()
        if mod_path.exists():
            mod_text = mod_path.read_text()
            exports.update(
                re.findall(
                    r"\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+(\w+)",
                    mod_text,
                )
            )
    return exports


def check_api_mock_keys(errors: list[str]) -> None:
    exports = _api_exports()
    if not exports:
        return
    tests_dir = ROOT / "frontend" / "src" / "__tests__"
    if not tests_dir.exists():
        return
    mock_start_re = re.compile(r'vi\.mock\(\s*["\']\.\./api["\']')
    mock_key_re = re.compile(r"^\s*(\w+)\s*:\s*vi\.fn\(")
    for path in sorted(tests_dir.glob("*.ts*")):
        rel = path.relative_to(ROOT).as_posix()
        in_mock = False
        depth = 0
        for n, line in enumerate(path.read_text().splitlines(), 1):
            if not in_mock:
                if mock_start_re.search(line):
                    in_mock = True
                    depth = line.count("(") - line.count(")")
                continue
            m = mock_key_re.match(line)
            if m and m.group(1) not in exports:
                errors.append(
                    f"{rel}:{n}: stale API mock `{m.group(1)}` is not exported by frontend/src/api.ts"
                )
            depth += line.count("(") - line.count(")")
            if depth <= 0:
                in_mock = False


def main() -> int:
    errors: list[str] = []
    check_noqa(errors)
    check_terminology(errors)
    check_gitignored_sources(errors)
    check_effect_suppressions(errors)
    check_spoiler_gate_regexes(errors)
    check_route_imports(errors)
    check_hardcoded_hex_colors(errors)
    check_css_tokens(errors)
    check_hardcoded_radius(errors)
    check_grid_1fr_overflow(errors)
    check_theme_color_utilities(errors)
    check_unprefixed_env_vars(errors)
    check_api_mock_keys(errors)
    check_lucide_stroke_width(errors)
    check_compose(errors)
    check_file_length(errors)
    check_hardcoded_canonical_terms(errors)
    for e in errors:
        print(e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
