# Schema-Driven System Profile Mechanics

Omen needs baseline tabletop mechanics—Character Sheets, Bestiary, Encounter Generator, Ad-Hoc Rolling, and NPC Difficulty Logic—that vary significantly across RPG rulesets (e.g., D&D 5e vs. Mörk Borg). We decided to keep Omen's core ruleset-agnostic (generic dice engine, structured Markdown/frontmatter sheets, rollable tables, and encounter instances) and express ruleset-specific stat schemas, roll tables, difficulty mappings, and encounter balance rules as declarative extensions inside each **System Profile**, with optional AI/Rulebook synthesis as a fallback.

## Considered Options

- **Freeform Markdown + AI-only**: Lowest upfront complexity, but cannot support deterministic encounter budgeting, one-click stat rolls, or reliable PC/enemy HP tracking.
- **First-class hardcoded rulesets**: Richer native support for a single system (e.g., D&D 5e), but breaks Omen's ruleset-agnostic core and makes adding new systems costly.

## Consequences

- Every mechanical feature (sheets, bestiary, encounters, ad-hoc rolls, NPC difficulty) must read its field definitions and formulas from the active System Profile rather than assuming D&D-specific concepts like CR or 6 ability scores.
- Campaigns remain DM-only Markdown files; switching a Campaign's System Profile requires handling schema differences gracefully.
