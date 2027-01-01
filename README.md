# Omen

**Local-first tabletop RPG Dungeon Master companion.**

Omen pairs a structured Markdown campaign workspace with an AI-assisted prep and live-table desk. It supports multiple RPG systems via schema-driven System Profiles (D&D 5e, Mörk Borg, CY_BORG, and custom profiles), enforces backend-level spoiler gating for NPC roleplay, and indexes PDF rulebooks locally with `sqlite-vec`.

## Quick Start (Docker Compose)

Download [docker-compose.yml](omen/docker-compose.yml) (or grab it from the [latest release](https://github.com/rendarth/omen/releases/latest)) and run:

```bash
# CPU (default)
docker compose up -d

# NVIDIA GPU
docker compose -f docker-compose.yml -f docker-compose.nvidia.yml up -d

# AMD ROCm GPU
docker compose -f docker-compose.yml -f docker-compose.rocm.yml up -d
```

Open **http://localhost:8000** in your browser.

### Quick Start with an AI CLI / Agent

Paste this into your AI CLI or coding agent of choice (Claude Code, OpenCode, Codex, Antigravity, etc.) to have it set up and launch Omen for you:

```text
Set up and run Omen (https://github.com/rendarth/omen) using Docker Compose:
1. Create a directory `./omen` and download the latest `docker-compose.yml` from https://github.com/rendarth/omen/releases/latest (also download `docker-compose.nvidia.yml` if this machine has an NVIDIA GPU with nvidia-container-toolkit, or `docker-compose.rocm.yml` if it has an AMD ROCm GPU).
2. Verify Docker (or Podman) and `docker compose` are available, and check whether port 8000 is free (if not, set `OMEN_PORT` to a free port in `.env`).
3. Start the stack with `docker compose up -d` (including the GPU override file if applicable).
4. Wait until the `omen` container is healthy and `http://localhost:${OMEN_PORT:-8000}` responds, then report the URL and whether Ollama is still pulling the default RP model (`ollama-init` logs).
```

### Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `OMEN_PORT` | `8000` | Host port mapped to Omen |
| `OMEN_VERSION` | `0.1.0` | Container image tag (`ghcr.io/rendarth/omen`) |
| `OMEN_RP_MODEL` | `rocinante-12b` | Default Ollama model pulled on first start |
| `OMEN_DEFAULT_NPC_DIALOGUE_MODEL` | `ollama/rocinante-12b` | Default model for NPC dialogue |
| `OMEN_DEFAULT_SYNTHESIS_MODEL` | `ollama/rocinante-12b` | Default model for campaign/session synthesis |

Cloud LLM providers (OpenRouter, OpenAI, Anthropic, etc.) can also be configured directly in the **Settings** tab inside the app.

## Key Features

- **Markdown Source of Truth** — Campaigns, NPCs, PCs, quests, plot threads, encounters, and sessions are stored as plain Markdown files with YAML frontmatter in `/data/workspace`.
- **Backend-Enforced Spoiler Gate** — NPC dialogue never leaks GM-only secrets or unrevealed plot beats.
- **Sourcebook Library** — Upload rulebook PDFs for local full-text + vector search (`sqlite-vec`) and bestiary extraction.
- **Live Table Desk** — Tri-pane session workspace with an Adventure Rail, inline beat prose, live NPC dialogue streaming, dice roller, and quick reference drawer.
- **System Profiles** — Schema-driven mechanics and terminology per tabletop system.

## Local Development

```bash
# Backend (Python 3.11+)
cd omen/backend
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn omen.main:app --reload --port 8000

# Frontend (Node 22+)
cd omen/frontend
npm ci
npm run dev
```

Run the full quality gate (lint, typecheck, tests, standards):

```bash
./omen/check
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## AI-Assisted Development

Omen was largely developed using LLMs under strict automated coding standards and a proven engineering workflow inspired by Matt Pocock's AI-assisted development practices. Every change is gated by `./omen/check` (strict typing, linting, duplication checks, domain/UI standards, and automated backend/frontend test suites) alongside documented architecture decisions ([omen/docs/adr/](omen/docs/adr/)) and coding standards ([omen/CODING_STANDARDS.md](omen/CODING_STANDARDS.md)).

