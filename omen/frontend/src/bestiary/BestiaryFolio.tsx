import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Sparkles, Trash2 } from "lucide-react";
import {
  createBestiaryEntry,
  deleteBestiaryEntry,
  draftBestiaryEntry,
  listBestiary,
  updateBestiaryEntry,
  type BestiaryEntryDetail,
  type BestiaryEntryWrite,
  type BestiarySource,
} from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { RollTriggerButton } from "../dice/RollTriggerButton";
import { useTerms } from "../terminology";
import {
  BestiaryForm,
  EMPTY_BESTIARY_FORM,
  draftToBestiaryForm,
  entryToBestiaryForm,
  type BestiaryFormState,
} from "./BestiaryForm";

interface BestiaryFolioProps {
  campaignSlug: string;
}

const SOURCE_LABELS: Record<BestiarySource, string> = {
  system_profile: "System",
  override: "Override",
  campaign: "Homebrew",
};

const SOURCE_FILTERS: Array<{ value: BestiarySource | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "system_profile", label: "System" },
  { value: "override", label: "Override" },
  { value: "campaign", label: "Homebrew" },
];

export function BestiaryFolio({ campaignSlug }: BestiaryFolioProps) {
  const terms = useTerms();
  const [entries, setEntries] = useState<BestiaryEntryDetail[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<BestiarySource | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"view" | "form">("view");
  const [form, setForm] = useState<BestiaryFormState>(EMPTY_BESTIARY_FORM);
  const [saving, setSaving] = useState(false);

  const [draftPrompt, setDraftPrompt] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [citations, setCitations] = useState<string[]>([]);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadEntries = useCallback(async () => {
    setError(null);
    try {
      const data = await listBestiary(campaignSlug);
      setEntries(data);
      setSelectedSlug((prev) =>
        prev && data.some((e) => e.slug === prev) ? prev : data[0]?.slug ?? null
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to load ${terms.bestiary.toLowerCase()}.`
      );
    } finally {
      setLoading(false);
    }
  }, [campaignSlug, terms.bestiary]);

  useEffect(() => {
    let cancelled = false;
    void listBestiary(campaignSlug)
      .then((data) => {
        if (cancelled) return;
        setEntries(data);
        setError(null);
        setSelectedSlug((prev) =>
          prev && data.some((e) => e.slug === prev) ? prev : data[0]?.slug ?? null
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : `Failed to load ${terms.bestiary.toLowerCase()}.`
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug, terms.bestiary]);

  const filteredEntries = useMemo(() => {
    if (sourceFilter === "all") return entries;
    return entries.filter((e) => e.source === sourceFilter);
  }, [entries, sourceFilter]);

  function startCreate() {
    setForm(EMPTY_BESTIARY_FORM);
    setCitations([]);
    setMode("form");
  }

  function startEdit(entry: BestiaryEntryDetail) {
    setForm(entryToBestiaryForm(entry));
    setCitations([]);
    setMode("form");
  }

  async function handleDraft() {
    if (!draftPrompt.trim()) return;
    setDrafting(true);
    setError(null);
    try {
      const res = await draftBestiaryEntry(campaignSlug, {
        prompt: draftPrompt.trim(),
      });
      setForm(draftToBestiaryForm(res.draft));
      setCitations(res.rulebook_citations ?? []);
      setMode("form");
      setDraftPrompt("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draft stat block.");
    } finally {
      setDrafting(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const payload: BestiaryEntryWrite = {
        name: form.name.trim(),
        threat_value: Number(form.threat_value) || 0,
        max_hp: Number(form.max_hp) || 1,
        hp_dice: form.hp_dice.trim(),
        defense: form.defense.trim() || null,
        role: form.role.trim(),
        tags: form.tagsText.split(",").map((t) => t.trim()).filter(Boolean),
        attacks: form.attacksText.split("\n").map((t) => t.trim()).filter(Boolean),
        notes: form.notes,
      };
      const saved = form.editingSlug
        ? await updateBestiaryEntry(campaignSlug, form.editingSlug, payload)
        : await createBestiaryEntry(campaignSlug, payload);
      await loadEntries();
      setSelectedSlug(saved.slug);
      setMode("view");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entry: BestiaryEntryDetail) {
    setDeleting(true);
    setError(null);
    try {
      await deleteBestiaryEntry(campaignSlug, entry.slug);
      setConfirmDelete(false);
      await loadEntries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete entry.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Source filter & AI Draft strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-2"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by source">
          {SOURCE_FILTERS.map((f) => {
            const active = sourceFilter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSourceFilter(f.value)}
                className="cursor-pointer border px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  borderColor: active ? "var(--accent-primary)" : "var(--border-subtle)",
                  backgroundColor: active ? "var(--accent-primary)" : "var(--bg-elevated)",
                  color: active ? "#ffffff" : "var(--text-secondary)", // color-ok: white text on solid accent fill
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draftPrompt}
            onChange={(e) => setDraftPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleDraft();
            }}
            placeholder="AI draft from sourcebooks…"
            className="w-48 border px-2.5 py-1 text-xs outline-none sm:w-64"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          />
          <button
            type="button"
            disabled={drafting || !draftPrompt.trim()}
            onClick={() => void handleDraft()}
            className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-xs font-medium disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{drafting ? "Drafting…" : "Draft"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="border-b px-5 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--accent-primary)",
          }}
        >
          {error}
        </div>
      )}

      <div className="min-h-0 flex-1">
        <SplitLedgerFolio
          title={terms.bestiary}
          countLabel={`${filteredEntries.length} ${filteredEntries.length === 1 ? "entry" : "entries"}`}
          filterPlaceholder={`Filter ${terms.bestiary.toLowerCase()}…`}
          items={filteredEntries}
          selectedId={selectedSlug}
          onSelect={(slug) => {
            setSelectedSlug(slug);
            setMode("view");
          }}
          getItemKey={(e) => e.slug}
          getItemTitle={(e) => e.name}
          getItemSubline={(e) =>
            [e.role, `Threat ${e.threat_value}`].filter(Boolean).join(" · ")
          }
          getItemSearchText={(e) =>
            `${e.name} ${e.role} ${e.tags.join(" ")} ${SOURCE_LABELS[e.source]}`
          }
          getItemBadge={(e) => (
            <span
              className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {SOURCE_LABELS[e.source]}
            </span>
          )}
          primaryAction={{ label: "New Entry", onClick: startCreate }}
          loading={loading}
          emptyListMessage={`No ${terms.bestiary.toLowerCase()} entries yet.`}
          renderFolio={(entry) => {
            if (mode === "form") {
              return (
                <div className="mx-auto max-w-3xl">
                  <BestiaryForm
                    form={form}
                    citations={citations}
                    saving={saving}
                    onChange={setForm}
                    onSubmit={(e) => void handleSave(e)}
                    onCancel={() => setMode("view")}
                  />
                </div>
              );
            }

            if (!entry) {
              return (
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  Select a stat block from the ledger or create a new entry.
                </p>
              );
            }

            const statEntries = Object.entries(entry.stats ?? {});

            return (
              <article
                className="mx-auto max-w-3xl space-y-5 border"
                style={{
                  padding: "var(--sheet-pad, 1.5rem)",
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--stat-rule, var(--border-subtle))",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <header
                  className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
                  style={{ borderColor: "var(--stat-rule, var(--border-subtle))" }}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className="text-2xl font-semibold"
                        style={{
                          fontFamily: "var(--font-display)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {entry.name}
                      </h3>
                      <span
                        className="border px-2 py-0.5 text-[11px] uppercase tracking-wider"
                        style={{
                          borderColor: "var(--stat-accent, var(--accent-primary))",
                          color: "var(--stat-accent, var(--accent-primary))",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        {SOURCE_LABELS[entry.source]}
                      </span>
                    </div>
                    <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                      {[entry.role, `Threat ${entry.threat_value}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>{entry.source === "system_profile" ? "Override" : "Edit"}</span>
                    </button>
                    {entry.source !== "system_profile" && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        aria-label={`Delete ${entry.name}`}
                        className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1.5 text-xs font-medium"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--accent-primary)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </header>

                {/* Vital stats strip */}
                <div
                  className="grid grid-cols-3 gap-3 border-b pb-4"
                  style={{ borderColor: "var(--stat-rule, var(--border-subtle))" }}
                >
                  <div>
                    <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                      Defense
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      {entry.defense ?? "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                      Hit Points
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      {entry.max_hp}
                      {entry.hp_dice && (
                        <>
                          {" "}
                          <RollTriggerButton
                            value={entry.hp_dice}
                            rollLabel={`${entry.name} — HP`}
                            className="border px-1.5 py-0.5 text-xs"
                          >
                            {entry.hp_dice}
                          </RollTriggerButton>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                      Threat
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      {entry.threat_value}
                    </div>
                  </div>
                </div>

                {/* Ability / Stat blocks */}
                {statEntries.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {statEntries.map(([k, v]) => (
                      <div
                        key={k}
                        className="border p-2 text-center"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                          {k}
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                          {String(v)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Attacks */}
                {entry.attacks.length > 0 && (
                  <section className="space-y-2">
                    <h4
                      className="text-xs font-semibold uppercase tracking-wider"
                      style={{ color: "var(--stat-accent, var(--accent-primary))" }}
                    >
                      Attacks & Actions
                    </h4>
                    <ul className="space-y-1.5">
                      {entry.attacks.map((atk, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between gap-2 border px-3 py-2 text-sm"
                          style={{
                            backgroundColor: "var(--bg-canvas)",
                            borderColor: "var(--border-subtle)",
                            borderRadius: "var(--radius-sm)",
                          }}
                        >
                          <span style={{ color: "var(--text-primary)" }}>{atk}</span>
                          <RollTriggerButton
                            value={atk}
                            rollLabel={`${entry.name} — ${atk}`}
                            className="shrink-0 border px-2 py-0.5 text-xs"
                          >
                            Roll
                          </RollTriggerButton>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Tags & Notes */}
                {entry.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {entry.tags.map((tag) => (
                      <span
                        key={tag}
                        className="border px-2 py-0.5 text-xs"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-muted)",
                          borderRadius: "var(--radius-sm)",
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                {entry.notes && (
                  <section className="space-y-1 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
                    <h4 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                      Tactics & Notes
                    </h4>
                    <p className="whitespace-pre-wrap text-sm" style={{ color: "var(--text-secondary)" }}>
                      {entry.notes}
                    </p>
                  </section>
                )}

                {confirmDelete && (
                  <ConfirmDialog
                    title={`Delete ${entry.name}?`}
                    message="This removes the custom stat block from this campaign."
                    confirmLabel={deleting ? "Deleting…" : "Delete"}
                    destructive
                    onCancel={() => setConfirmDelete(false)}
                    onConfirm={() => void handleDelete(entry)}
                  />
                )}
              </article>
            );
          }}
        />
      </div>
    </div>
  );
}
