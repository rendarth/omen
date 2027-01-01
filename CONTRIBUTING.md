# Contributing to Omen

Thanks for contributing to Omen!

## Setup

After cloning, enable the repository git hooks (Conventional Commits + quality gate):

```bash
git config core.hooksPath .githooks
```

### Prerequisites

- **Python 3.11+** (`omen/backend`)
- **Node.js 22+** (`omen/frontend`)

Install dependencies:

```bash
cd omen/backend && pip install -e ".[dev]"
cd ../frontend && npm ci
```

## Quality Gate

Run `./omen/check` before opening a pull request. It runs:

- Repo standards (`omen/scripts/check_standards.py`) & duplication (`jscpd`)
- Backend: `ruff check`, `ruff format --check`, `mypy --strict`, `pytest`
- Frontend: `eslint`, `tsc --noEmit`, `vitest run`

Pre-commit runs `./omen/check --fast`; pre-push and CI run the full `./omen/check`.

## Conventions

- **AI Disclosure**: Omen is largely developed using LLMs under strict coding standards and a proven workflow (following Matt Pocock's AI-assisted development practices). AI-assisted contributions are welcome, **provided you explicitly note that you used AI and which model/tool you used** in your pull request description (or commit message). You are still responsible for reviewing the diff and ensuring `./omen/check` passes.
- **Commits**: Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`). Reference issues with `Fixes #N` or `Closes #N`.
- **Coding Standards**: See [omen/CODING_STANDARDS.md](omen/CODING_STANDARDS.md).
- **UI Design System**: All frontend changes should follow [omen/docs/ui-design-system.md](omen/docs/ui-design-system.md) and use the CSS tokens in `omen/frontend/src/index.css`.
- **Architecture Decisions**: See [omen/docs/adr/](omen/docs/adr/) and [omen/GLOSSARY.md](omen/GLOSSARY.md).

## Building the All-in-One Container Locally

```bash
cd omen
docker compose up --build
```
