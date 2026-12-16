#!/usr/bin/env python3
"""Mechanical standards that no off-the-shelf linter covers. Run from ./check.

- noqa:       every `# noqa` in backend/ names a rule and gives a reason (`- why`);
              `# noqa: S101` is banned in production code (`backend/omen/`).
- terminology: no hard-coded glossary terms in frontend string literals or JSX text
               (including lowercase multi-word prose); use resolveTerm()
               (frontend/src/terminology.ts). Opt out per line with `// term-ok: <reason>`.
- gitignore:  no source file under backend/omen/ or frontend/src/ may be gitignored.
- effects:    no new `eslint-disable` for `react-hooks/set-state-in-effect`.
- file length: warn (non-blocking) when a source file passes MAX_LINES.
"""

from __future__ import annotations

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
JSX_TEXT_RE = re.compile(r">([^<>{}\n]+)<|^\s*([A-Za-z][^<>{}=;()\"'`?:,\n]*)$")

# Temporary debt allowlists tied to open issues; remove each entry when its issue lands.
GITIGNORE_DEBT_PREFIXES = (
    "frontend/src/workspace/",  # #35
)
NOQA_S101_DEBT = {
    "backend/omen/npc_context.py",  # #36
}
EFFECT_SUPPRESSION_DEBT = {
    "frontend/src/SynthesisBox.tsx",  # #37
    "frontend/src/NPCDialogueBox.tsx",  # #37
    "frontend/src/RulebookPanel.tsx",  # #37
    "frontend/src/entities/EntityWorkspace.tsx",  # #37
    "frontend/src/workspace/useCampaignWorkspace.ts",  # #37
}
TERM_DEBT = {
    ("frontend/src/entities/EntityWorkspace.tsx", "Failed to load campaign entities"),  # #38
    ("frontend/src/entities/entityKinds.tsx", "Failed to save session"),  # #38
    ("frontend/src/entities/entityKinds.tsx", "Failed to save plot thread"),  # #38
    ("frontend/src/workspace/useCampaignWorkspace.ts", "Failed to load campaigns"),  # #38
    ("frontend/src/workspace/useCampaignWorkspace.ts", "Failed to open campaign"),  # #38
    ("frontend/src/workspace/useCampaignWorkspace.ts", "Failed to create campaign"),  # #38
}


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
    for path in py_files():
        rel = path.relative_to(ROOT).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            m = NOQA_RE.search(line)
            if not m:
                continue
            if not re.match(r":\s*[A-Z]+\d+(,\s*[A-Z]+\d+)*\s+-\s+\S", m["rest"]):
                errors.append(f"{rel}:{n}: noqa needs `: RULE - reason`")
            if rel.startswith("backend/omen/") and S101_RE.search(m["rest"]):
                if rel not in NOQA_S101_DEBT:
                    errors.append(
                        f"{rel}:{n}: `# noqa: S101` is banned in production code;"
                        " raise an explicit error instead"
                    )


def literals(line: str, *, is_tsx: bool) -> list[str]:
    code = line.split("//")[0] if "http" not in line else line
    found: list[str] = []
    for raw in STRING_RE.findall(code):
        found.append(INTERP_RE.sub("", raw) if raw.startswith("`") else raw)
    if is_tsx:
        for m in JSX_TEXT_RE.finditer(re.sub(r"\{[^{}]*\}", " ", code)):
            found.append(m.group(1) or m.group(2) or "")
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
        *(p.relative_to(ROOT).as_posix() for p in (ROOT / "backend" / "omen").rglob("*.py") if "__pycache__" not in p.parts),
        *(p.relative_to(ROOT).as_posix() for p in (ROOT / "frontend" / "src").rglob("*.ts*") if p.suffix in {".ts", ".tsx"}),
    ]
    if not sources:
        return
    proc = subprocess.run(
        ["git", "check-ignore", "--stdin"],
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
        if not rel.startswith(GITIGNORE_DEBT_PREFIXES):
            errors.append(
                f"{rel}: source file is gitignored (hides it from git and jscpd); fix .gitignore"
            )


def check_effect_suppressions(errors: list[str]) -> None:
    for path in tsx_files():
        rel = path.relative_to(ROOT).as_posix()
        if rel in EFFECT_SUPPRESSION_DEBT:
            continue
        for n, line in enumerate(path.read_text().splitlines(), 1):
            if EFFECT_DISABLE_RE.search(line):
                errors.append(
                    f"{rel}:{n}: new `react-hooks/set-state-in-effect` suppression is forbidden;"
                    " use a key prop or derived state"
                )


def warn_long_files() -> None:
    for path in [*py_files(), *tsx_files()]:
        if "tests" in path.parts:
            continue
        n = len(path.read_text().splitlines())
        if n > MAX_LINES:
            print(f"warning: {path.relative_to(ROOT)} has {n} lines (> {MAX_LINES}); split it")


def main() -> int:
    errors: list[str] = []
    check_noqa(errors)
    check_terminology(errors)
    check_gitignored_sources(errors)
    check_effect_suppressions(errors)
    warn_long_files()
    for e in errors:
        print(e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
