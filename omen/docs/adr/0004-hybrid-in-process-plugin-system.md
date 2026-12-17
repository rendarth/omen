# Hybrid In-Process Plugin System

Omen needs a **Plugin** system so DMs can extend the app with custom **System Profiles**, **Synthesis Agents**, **Bestiary** importers, and transcription backends without modifying core code. Because Omen is a local single-user application run by the DM (directly or via Docker), we decided on a hybrid model: folder-based discovery (`workspace/plugins/<plugin-id>/plugin.yaml`) supporting declarative YAML/JSON packs for data-driven extensions (**System Profiles**, **Synthesis Agents**) alongside in-process Python modules for code hooks (**Bestiary** importers, transcription backends, and optional Python **Synthesis Agents**). Newly discovered plugins default to disabled, toggle live at runtime with fault isolation, declare settings via a schema in their **Plugin Manifest** (routing `secret` fields to Omen's credential store), and never bypass Omen's core-enforced **Spoiler Gate** or overwrite built-in IDs.

## Considered Options

- **Pure in-process Python packages (`entry_points` only)**: Uniform code-first model, but requires `pip`/`uv` installation and Python authoring even for purely declarative **System Profiles** or **Synthesis Agents**.
- **Out-of-process CLI/HTTP or WASM sandbox**: Language-agnostic and process-isolated, but adds substantial IPC, packaging, and serialization overhead that is unnecessary for a local single-user DM tool where plugins are explicitly installed and enabled by the DM.

## Consequences

- Authors can ship data-only **System Profiles** and **Synthesis Agents** with zero Python code, while code plugins get direct, low-latency access to Omen's Python hook protocols.
- In-process Python plugins run with Omen's process privileges; Omen mitigates accidental breakage via opt-in enablement (disabled by default), fault isolation (errored plugins are surfaced in Settings without crashing Omen), and built-in ID collision rejection.
- Plugin configuration UI is strictly schema-driven in v1—plugins cannot inject custom frontend JavaScript or UI bundles.
- Omen's backend remains the sole enforcer of the **Spoiler Gate** before passing any campaign context to a plugin hook.
