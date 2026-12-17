import { useCallback, useEffect, useState } from "react";
import { Plus, Search, Sparkles, Trash2 } from "lucide-react";
import {
  BestiaryEntryDetail,
  BestiaryEntryWrite,
  BestiarySource,
  createBestiaryEntry,
  deleteBestiaryEntry,
  draftBestiaryEntry,
  listBestiary,
  updateBestiaryEntry,
} from "../api";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { useTerms } from "../terminology";
import {
  BestiaryForm,
  BestiaryFormState,
  EMPTY_BESTIARY_FORM,
  draftToBestiaryForm,
  entryToBestiaryForm,
} from "./BestiaryForm";

interface BestiaryPanelProps {
  campaignSlug: string;
}

const SOURCE_LABELS: Record<BestiarySource, string> = {
  system_profile: "System",
  override: "Override",
  campaign: "Homebrew",
};

export function BestiaryPanel({ campaignSlug }: BestiaryPanelProps) {
  const terms = useTerms();
  const [entries, setEntries] = useState<BestiaryEntryDetail[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<BestiarySource | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"view" | "form">("view");
  const [form, setForm] = useState<BestiaryFormState>(EMPTY_BESTIARY_FORM);
  const [saving, setSaving] = useState(false);

  const [draftPrompt, setDraftPrompt] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [citations, setCitations] = useState<string[]>([]);

  const loadEntries = useCallback(async () => {
    setError(null);
    try {
      const data = await listBestiary(campaignSlug, {
        q: search.trim() || undefined,
        source: sourceFilter === "all" ? undefined : sourceFilter,
      });
      setEntries(data);
      setSelectedSlug((prev) =>
        prev && data.some((e) => e.slug === prev) ? prev : data[0]?.slug ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to load ${terms.bestiary.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [campaignSlug, search, sourceFilter]);

  useEffect(() => {
    let cancelled = false;
    void listBestiary(campaignSlug, {
      q: search.trim() || undefined,
      source: sourceFilter === "all" ? undefined : sourceFilter,
    })
      .then((data) => {
        if (cancelled) return;
        setEntries(data);
        setSelectedSlug((prev) =>
          prev && data.some((e) => e.slug === prev) ? prev : data[0]?.slug ?? null
        );
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : `Failed to load ${terms.bestiary.toLowerCase()}.`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug, search, sourceFilter]);

  const selected = entries.find((e) => e.slug === selectedSlug) ?? null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: BestiaryEntryWrite = {
        name: form.name.trim(),
        role: form.role.trim(),
        threat_value: Number(form.threat_value) || 0,
        max_hp: Math.max(1, Number(form.max_hp) || 1),
        hp_dice: form.hp_dice.trim() || null,
        defense: form.defense.trim() || null,
        attacks: form.attacksText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        tags: form.tagsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        notes: form.notes.trim(),
      };
      const saved = form.editingSlug
        ? await updateBestiaryEntry(campaignSlug, form.editingSlug, payload)
        : await createBestiaryEntry(campaignSlug, payload);
      setMode("view");
      setCitations([]);
      await loadEntries();
      setSelectedSlug(saved.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entry: BestiaryEntryDetail) {
    setError(null);
    try {
      await deleteBestiaryEntry(campaignSlug, entry.slug);
      await loadEntries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete entry.");
    }
  }

  async function handleDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!draftPrompt.trim()) return;
    setDrafting(true);
    setError(null);
    try {
      const res = await draftBestiaryEntry(campaignSlug, {
        prompt: draftPrompt.trim(),
        use_rulebooks: true,
      });
      setForm(draftToBestiaryForm(res.draft));
      setCitations(res.rulebook_citations);
      setMode("form");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draft entry.");
    } finally {
      setDrafting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {terms.bestiary}
          </h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            System Profile base creatures layered with {terms.campaign} homebrew and overrides.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY_BESTIARY_FORM);
            setCitations([]);
            setMode("form");
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-sm font-medium"
          style={{
            backgroundColor: "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          New Entry
        </button>
      </div>

      {/* Draft from Rulebook bar */}
      <form
        onSubmit={(e) => void handleDraft(e)}
        className="flex flex-wrap items-center gap-2 border p-3"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        <Sparkles
          className="h-4 w-4 shrink-0"
          strokeWidth={1.75}
          style={{ color: "var(--accent-primary)" }}
        />
        <input
          type="text"
          value={draftPrompt}
          onChange={(e) => setDraftPrompt(e.target.value)}
          placeholder={`Draft from ${terms.rulebooks} (e.g. Mire Drake, CR 3 swamp predator)...`}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <button
          type="submit"
          disabled={drafting || !draftPrompt.trim()}
          className="cursor-pointer border px-3 py-1 text-xs font-medium disabled:opacity-50"
          style={{
            borderColor: "var(--border-strong)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {drafting ? "Drafting..." : "Draft"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="border px-3 py-2 text-sm"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* Left: Search, Filter & List */}
        <div className="space-y-3">
          <div
            className="flex items-center gap-2 border px-2.5 py-1.5"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Search className="h-4 w-4" strokeWidth={1.75} style={{ color: "var(--text-muted)" }} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${terms.bestiary.toLowerCase()}...`}
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["all", "system_profile", "campaign", "override"] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className="cursor-pointer border px-2 py-0.5 text-xs"
                style={{
                  borderRadius: "var(--radius-sm)",
                  borderColor:
                    sourceFilter === src ? "var(--accent-primary)" : "var(--border-subtle)",
                  backgroundColor:
                    sourceFilter === src ? "var(--accent-subtle)" : "transparent",
                }}
              >
                {src === "all" ? "All" : SOURCE_LABELS[src]}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            {loading ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Loading {terms.bestiary.toLowerCase()}...
              </p>
            ) : entries.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                No matching creatures.
              </p>
            ) : (
              entries.map((entry) => {
                const isSelected = mode === "view" && selected?.slug === entry.slug;
                return (
                  <button
                    key={entry.slug}
                    type="button"
                    onClick={() => {
                      setSelectedSlug(entry.slug);
                      setMode("view");
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 border px-3 py-2 text-left text-sm"
                    style={{
                      borderRadius: "var(--radius-sm)",
                      borderColor: isSelected
                        ? "var(--accent-primary)"
                        : "var(--border-subtle)",
                      backgroundColor: isSelected
                        ? "var(--accent-subtle)"
                        : "var(--bg-surface)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{entry.name}</div>
                      <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                        {entry.role || "Creature"} · HP {entry.max_hp}
                      </div>
                    </div>
                    <span
                      className="shrink-0 border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
                      style={{
                        borderColor: "var(--border-subtle)",
                        borderRadius: "var(--radius-sm)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {SOURCE_LABELS[entry.source]}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Detail or Form */}
        <div
          className="border p-5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {mode === "form" ? (
            <BestiaryForm
              form={form}
              citations={citations}
              saving={saving}
              onChange={setForm}
              onSubmit={(e) => void handleSave(e)}
              onCancel={() => setMode("view")}
            />
          ) : selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-semibold">{selected.name}</h2>
                    <span
                      className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
                      style={{
                        borderColor: "var(--border-subtle)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      {SOURCE_LABELS[selected.source]}
                    </span>
                  </div>
                  <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    {selected.role || "Creature"} · Threat {selected.threat_value}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm(entryToBestiaryForm(selected));
                      setCitations([]);
                      setMode("form");
                    }}
                    className="cursor-pointer border px-3 py-1 text-xs font-medium"
                    style={{
                      borderColor: "var(--border-strong)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {selected.source === "system_profile" ? "Override" : "Edit"}
                  </button>
                  {selected.source !== "system_profile" && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(selected)}
                      className="inline-flex cursor-pointer items-center gap-1 border px-3 py-1 text-xs font-medium"
                      style={{
                        borderColor: "var(--danger)",
                        color: "var(--danger)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {selected.source === "override" ? "Revert to System" : "Delete"}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-sm">
                <RollTriggerButton
                  value={selected.hp_dice ?? selected.max_hp}
                  rollLabel={`${selected.name} — HP`}
                  className="border p-2.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Max HP
                  </div>
                  <div className="font-mono font-semibold">
                    {selected.max_hp}
                    {selected.hp_dice ? ` (${selected.hp_dice})` : ""}
                  </div>
                </RollTriggerButton>
                <RollTriggerButton
                  value={selected.defense}
                  rollLabel={`${selected.name} — Defense`}
                  className="border p-2.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Defense
                  </div>
                  <div className="font-mono font-semibold">
                    {selected.defense ?? "—"}
                  </div>
                </RollTriggerButton>
                <RollTriggerButton
                  value={selected.threat_value}
                  rollLabel={`${selected.name} — Threat`}
                  className="border p-2.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Threat
                  </div>
                  <div className="font-mono font-semibold">{selected.threat_value}</div>
                </RollTriggerButton>
              </div>

              {selected.attacks.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider">
                    Attacks
                  </h3>
                  <ul className="space-y-1 text-sm">
                    {selected.attacks.map((atk, idx) => (
                      <li key={idx}>
                        <RollTriggerButton
                          value={atk}
                          rollLabel={`${selected.name} — ${atk}`}
                          className="rounded border border-transparent px-1.5 py-0.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                        >
                          {atk}
                        </RollTriggerButton>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selected.tags.map((tag) => (
                    <span
                      key={tag}
                      className="border px-2 py-0.5 text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {selected.notes && (
                <div>
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider">
                    Notes
                  </h3>
                  <p className="whitespace-pre-wrap text-sm">{selected.notes}</p>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Select a creature to inspect its stat block, or create a new entry.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
