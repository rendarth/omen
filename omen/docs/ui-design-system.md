# Omen UI Design System & Workspace Spec

This document defines the visual language, theming contract, and workspace shell for Omen. Every frontend change and agent-implemented ticket must follow this spec.

## 1. Core Aesthetic: Editorial Tabletop Notebook

Omen is a local-first **DM** companion built on Markdown files (see [ADR-0001](./adr/0001-markdown-source-of-truth.md)). The UI must feel like a high-craft **editorial tool and tabletop notebook**—closer to a printed RPG sourcebook or bespoke literary workspace than a developer SaaS dashboard.

- **Typography-first hierarchy**: Use real display/serif headings, legible body copy, and purposeful monospace for metadata, slugs, and raw Markdown.
- **Tactile surface hierarchy**: Separate canvas, surface, and elevated layers through tonal contrast, hairline rules, and subtle texture—not floating card grids.
- **Restrained chrome**: Keep navigation quiet and content prominent. Generous whitespace on a fluid full-width workspace canvas (no narrow `max-w-3xl` cap) so multi-column reading and side-by-side DM notes breathe naturally.
- **Dark-mode-first**: Default to dark polarity for dimly lit table/DM-screen use, while allowing individual **System Profiles** to declare either dark or light base polarity.

## 2. Explicit Anti-AI-Slop Rules

Do **not** introduce any of the following patterns:

- **No neon glows or colored drop-shadows** (e.g., glowing buttons, ambient radial gradients behind cards).
- **No gradient text** or decorative multi-stop background gradients.
- **No glassmorphism** (`backdrop-blur` translucent cards).
- **No emoji-as-icons** in navigation, headers, badges, or empty states.
- **No generic 3-column stat/placeholder card grids** as the primary workspace layout.
- **No unbundled `Inter` / default system-sans fallback** for headings and prose.

## 3. Typography & Offline-First Fonts

Omen is local-first and must render identically with zero network access.

- Bundle all fonts locally via `@fontsource/*` packages (no Google Fonts CDN links).
- Define three semantic font tokens overridden per **System Profile**:
  - `--font-display`: Editorial/book serif or stark zine display font for page and section headings.
  - `--font-body`: High-legibility sans or serif for UI chrome and long-form notes.
  - `--font-mono`: Crisp monospace for slugs, file paths, YAML frontmatter, and raw Markdown source.

## 4. Semantic Design Tokens

All styling must reference semantic CSS custom properties on `:root` (overridden by the active **System Profile**), never hardcoded palette hex values in components:

- **Surfaces**: `--bg-canvas`, `--bg-surface`, `--bg-elevated`
- **Borders**: `--border-subtle`, `--border-strong`
- **Text**: `--text-primary`, `--text-secondary`, `--text-muted`
- **Accents & Status**: `--accent-primary`, `--accent-hover`, `--accent-subtle`, `--danger`
- **Spoiler Gate**: `--spoiler-dm-bg`, `--spoiler-dm-border`, `--spoiler-npc-bg`, `--spoiler-npc-border`
- **Shape**: `--radius-sm`, `--radius-md` (allows profiles like `mork-borg` and `cy-borg` to enforce `0px` sharp corners)
- **Typography**: `--font-display`, `--font-body`, `--font-mono`

## 5. Built-in System Profile Identities

All **System Profiles** share one unified layout and component grammar, overriding palette, typography, border/corner character, and terminology:

| Profile | Visual Identity | Corner Radius | Typography Character |
| --- | --- | --- | --- |
| `generic` | Warm obsidian/charcoal, soft parchment text, muted amber ink | Subtle (`4px`) | Editorial serif display + clean sans body |
| `dnd5e` | Deep leather/mahogany darks, warm ivory text, burnished gold/crimson accents, refined hairline rules | Subtle (`4px`) | Classic book serif headings + readable body |
| `mork-borg` | Stark pitch-black, bone white, acid yellow, heavy/raw borders (zine feel) | Sharp (`0px`) | High-contrast display + stark monospace |
| `cy-borg` | Void blue-black, crisp off-white, electric cyan/magenta accents | Sharp (`0px`) | Technical monospace-forward |

### Dynamic Terminology Wiring

All domain section and entity labels (**Campaign**, **Session**, **NPC**, **Plot Thread**, etc.) must resolve through the active `SystemProfile.terminology` map, falling back to canonical terms from [GLOSSARY.md](../GLOSSARY.md) when a profile does not override a term.

## 6. Workspace Shell & Navigation

Replace the flat Campaign-list sidebar + 3-card detail view with a **two-level workspace shell**:

1. **Sidebar Header — Campaign Switcher**: Compact dropdown/popover at the top of the sidebar showing the active **Campaign** name and **System Profile**, with quick switching and `+ New Campaign`.
2. **Sidebar Body — Active Campaign Sections**: Dedicated navigation for the active Campaign:
   - `Overview` (`campaign.md`)
   - `Sessions` (label resolved via `SystemProfile.terminology`)
   - `NPCs` (label resolved via `SystemProfile.terminology`)
   - `Plot Threads` (label resolved via `SystemProfile.terminology`)
   - `System Profile & Rulebooks`
3. **Main Workspace**: Editorial reading/editing canvas with clean header bar, restrained contextual actions, and full-height focus on the active section.

## 7. Markdown Presentation

- Render Markdown files (`campaign.md`, Session notes, NPC profiles, Plot Threads) as **styled editorial prose by default** (proper typographic scale, blockquotes, lists, horizontal rules, tables).
- Provide a clean, unobtrusive `Source` toggle in the document header to inspect raw Markdown (including YAML frontmatter) in `--font-mono`.

## 8. Spoiler Gate Visual Language

Because the **Spoiler Gate** (see [ADR-0002](./adr/0002-backend-enforced-spoiler-gate.md)) is a critical boundary between what the **DM** knows and what an AI-voiced **NPC** can see, the UI must make visibility unmistakable at a glance:

- **`dm-only` blocks/notes**: Marked with a distinct left-margin rule (`--spoiler-dm-border`), subtle tinted margin/surface (`--spoiler-dm-bg`), and a compact `DM Only` visibility pill with a `Lock` icon.
- **`npc:<id>` / NPC-visible blocks**: Marked with `--spoiler-npc-border` / `--spoiler-npc-bg` and a compact visibility pill with an `Eye` icon naming the scoped NPC(s).

## 9. Iconography

- Use `lucide-react` with thin, consistent stroke weight (`strokeWidth={1.5}` or `1.75`).
- Use icons sparingly: navigation items, primary actions, `Source` toggle, and **Spoiler Gate** visibility pills. Never use decorative icons or emojis.

## 10. Component Primitives & Layout Verdict

> **Status**: Validated via UI prototype (**Variant A — Ledger & Margin**).

- **Component primitives**: Keep the frontend free of opinionated UI kits. Build small, bespoke accessible components on **Tailwind CSS v4 + semantic CSS tokens**, pulling in unstyled headless primitives (e.g., Radix) only where accessibility warrants it (dialogs, Campaign switcher popover).
- **Primary layout (Ledger & Margin)**:
  - Left two-level sidebar (`240px`): Campaign switcher popover at the top + active Campaign section navigation below.
  - Fluid full-width main workspace (no `max-w-3xl` cap) with masthead, `Prose | Source` segmented toggle, and a side-by-side ~60/40 **Player Card** + sticky **`DMOnlyCard`** split on desktop (`lg+`) so player-safe content and restricted DM notes/synthesis stay visible together.
  - Quiet right margin rail (`256px`, `xl+`) for active **System Profile** switching and quick-reference ledger (active Plot Threads, key NPCs).

### Editorial `Card` Primitive (`frontend/src/components/Card.tsx`)

All core workspace sections wrap content in the shared `Card` primitive so borders, surfaces, corner radii, and overflow containment stay uniform across every **System Profile** (`generic`, `dnd5e`, `mork-borg`, `cy-borg`):

- **Variants**:
  - `default` — primary editorial surface (`--bg-surface`, hairline `--border-subtle`, `--radius-md`).
  - `elevated` — nested or secondary surface (`--bg-elevated`, `--border-subtle`, `--radius-md`), used for player-safe content cards inside a `default` workspace shell.
  - `dm-only` — **Spoiler Gate** restricted block (`--spoiler-dm-bg`, `border-l-2` with `--spoiler-dm-border`, `--radius-md`). `DMOnlyCard` wraps this variant directly so DM-only blocks and regular cards stay visually aligned.
  - `npc-scoped` — NPC-visible scoped block (`--spoiler-npc-bg`, `border-l-2` with `--spoiler-npc-border`, `--radius-md`).
- **Slots**: `title`, `subtitle`, custom `header`, right-aligned `actions`, and `children` body (`bodyClassName`), with polymorphic `as` (`section`, `article`, `aside`, `div`) and `padding` (`none`, `sm`, `md`, `lg`).
- **Overflow & radius rules**:
  - Every `Card` enforces `min-w-0 max-w-full` and wraps header/body slots in `min-w-0` containers so long tokens, Markdown tables, and code blocks never blow out flex/grid tracks (pair with `minmax(0, 1fr)` on parent grids and `min-w-0` on `<main>`).
  - Never hardcode Tailwind `rounded-md` / `rounded-lg` on cards or controls; always use `--radius-md` / `--radius-sm` so `0px` profiles (`mork-borg`, `cy-borg`) render sharp corners everywhere.
