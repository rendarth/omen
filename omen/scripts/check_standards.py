#!/usr/bin/env python3
"""Mechanical standards that no off-the-shelf linter covers. Run from ./check.

- noqa:       every `# noqa` in backend/ names a rule and gives a reason (`- why`).
- terminology: no hard-coded glossary terms in frontend string literals or JSX text;
               use resolveTerm() (frontend/src/terminology.ts). Opt out per line with
               `// term-ok: <reason>`.
- file length: warn (non-blocking) when a source file passes MAX_LINES.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_LINES = 600
GLOSSARY = r"NPCs?|Campaigns?|Sessions?|Plot Threads?|Rulebooks?|Dungeon Master"
TERM_RE = re.compile(rf"\b({GLOSSARY})\b")
NOQA_RE = re.compile(r"#\s*noqa\b(?P<rest>.*)$")
STRING_RE = re.compile(r"\"[^\"\n]*\"|'[^'\n]*'|`[^`\n]*`")
JSX_TEXT_RE = re.compile(r">([^<>{}\n]+)<|^\s*([A-Za-z][^<>{}=;()\n]*)$")


def py_files() -> list[Path]:
    return [p for p in (ROOT / "backend").rglob("*.py") if ".venv" not in p.parts]


def tsx_files() -> list[Path]:
    src = ROOT / "frontend" / "src"
    return [
        p
        for p in src.rglob("*.ts*")
        if "__tests__" not in p.parts and p.name != "terminology.ts" and p.suffix in {".ts", ".tsx"}
    ]


def check_noqa(errors: list[str]) -> None:
    for path in py_files():
        for n, line in enumerate(path.read_text().splitlines(), 1):
            m = NOQA_RE.search(line)
            if m and not re.match(r":\s*[A-Z]+\d+(,\s*[A-Z]+\d+)*\s+-\s+\S", m["rest"]):
                errors.append(f"{path.relative_to(ROOT)}:{n}: noqa needs `: RULE - reason`")


def literals(line: str) -> list[str]:
    code = line.split("//")[0] if "http" not in line else line
    found = STRING_RE.findall(code)
    for m in JSX_TEXT_RE.finditer(re.sub(r"\{[^{}]*\}", " ", code)):
        found.append(m.group(1) or m.group(2) or "")
    return found


def check_terminology(errors: list[str]) -> None:
    for path in tsx_files():
        for n, line in enumerate(path.read_text().splitlines(), 1):
            s = line.strip()
            if s.startswith(("import ", "//", "*", "/*")) or "term-ok:" in line:
                continue
            if "className" in s or "aria-" in s and "label" not in s:
                s = re.sub(r"className=(\"[^\"]*\"|\{[^}]*\})", "", s)
            for lit in literals(s):
                if TERM_RE.search(lit):
                    errors.append(
                        f"{path.relative_to(ROOT)}:{n}: hard-coded term in {lit.strip()[:50]!r};"
                        " use resolveTerm() or add `// term-ok: reason`"
                    )
                    break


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
    warn_long_files()
    for e in errors:
        print(e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
