# Omen

Omen is a local first app for prepping and running tabletop RPGs. Your campaign notes are stored as plain Markdown files on your machine, then you can use local or cloud AI models (LLMs) to help prep sessions, search uploaded rulebooks and sourcebooks, and roleplay NPCs during a game without being worried about giving too much away.

It works with D&D 5e, Mörk Borg, CY_BORG, or custom system profiles you define yourself. I'm hoping to add a plugin system so you can just drop in the rules for other TTRPGs, but I just haven't gotten to that yet.

## What you need

- Docker (or Podman) with Docker Compose
- An LLM to power the AI features. You have two options:
  - Local (default): The compose stack runs Ollama and pulls `rocinante-12b` on first start (~8 GB download). You'll want a GPU with at least 8 GB VRAM (NVIDIA with `nvidia-container-toolkit`, or AMD with ROCm) or 16 GB+ system RAM if running on CPU. You can also swap in a smaller model with `OMEN_RP_MODEL`.
  - Cloud: If you don't want to run models locally, bring an API key from OpenRouter, OpenAI, Anthropic, or another provider and configure it in the Settings tab after startup.
- Free ports `8000` (Omen, configurable via `OMEN_PORT`) and `11434` (Ollama)

## Quick start (Docker Compose)

Download [docker-compose.yml](omen/docker-compose.yml) (or grab it from the [latest release](https://github.com/rendarth/omen/releases/latest)) and run:

```bash
# CPU (default)
docker compose up -d

# NVIDIA GPU
docker compose -f docker-compose.yml -f docker-compose.nvidia.yml up -d

# AMD ROCm GPU
docker compose -f docker-compose.yml -f docker-compose.rocm.yml up -d
```

Then open http://localhost:8000 in your browser.

### Setup with an AI CLI or agent

If you use an AI CLI or coding agent (Claude Code, OpenCode, Codex, Antigravity, etc.), paste this prompt to have it set up and start Omen for you:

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

You can also configure cloud LLM providers (OpenRouter, OpenAI, Anthropic, and others) in the Settings tab inside the app.

## What it does

- Plain Markdown storage: Campaigns, NPCs, PCs, quests, plot threads, encounters, and sessions are stored as Markdown files with YAML frontmatter in `/data/workspace`, so you can edit or back them up with any tool you like.
- Spoiler-safe NPC roleplay: The backend filters out GM-only notes and unrevealed plot beats before sending context to the model, so NPCs won't accidentally spoil things during dialogue.
- Local rulebook search: Upload PDF rulebooks to search them locally with full-text and vector search (`sqlite-vec`), or extract monsters into your bestiary.
- Live session desk: A three-pane view for running a session at the table, with your adventure outline on the side, scene notes in the middle, and tools for live NPC dialogue, dice rolling, and quick rules lookups.
- Custom RPG systems: System Profiles let you swap out mechanics and terminology depending on what game you're running.

## Local development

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

Run the full check suite (lint, typecheck, tests, and standards):

```bash
./omen/check
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## AI-assisted development

Most of Omen was written with LLMs, using a workflow inspired by Matt Pocock's AI-assisted development practices. Every change has to pass `./omen/check` (typechecks, linting, duplication checks, domain/UI checks, and backend/frontend tests) and follow the architecture decisions in [omen/docs/adr/](omen/docs/adr/) and the coding standards in [omen/CODING_STANDARDS.md](omen/CODING_STANDARDS.md).
