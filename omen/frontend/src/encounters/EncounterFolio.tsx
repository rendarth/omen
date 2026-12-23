import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, Plus, Save, Sparkles, Swords, Trash2 } from "lucide-react";
import {
  createEncounter,
  deleteEncounter,
  generateEncounter,
  getEncounter,
  listEncounters,
  listPCs,
  listSessions,
  updateEncounter,
  type EncounterCombatant,
  type EncounterSummary,
  type PCSummary,
  type SessionSummary,
} from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SplitLedgerFolio } from "../components/SplitLedgerFolio";
import { useTerms } from "../terminology";
import { CombatantCard } from "./CombatantCard";

interface EncounterFolioProps {
  campaignSlug: string;
}

const DIFFICULTIES = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
  { value: "deadly", label: "Deadly" },
];

export function EncounterFolio({ campaignSlug }: EncounterFolioProps) {
  const terms = useTerms();
  const [savedEncounters, setSavedEncounters] = useState<EncounterSummary[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [pcs, setPcs] = useState<PCSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [difficulty, setDifficulty] = useState("medium");
  const [theme, setTheme] = useState("");
  const [allowAiFallback, setAllowAiFallback] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [name, setName] = useState(`New ${terms.encounter}`);
  const [sessionSlug, setSessionSlug] = useState("");
  const [budgetTarget, setBudgetTarget] = useState(0);
  const [budgetUsed, setBudgetUsed] = useState(0);
  const [partySummary, setPartySummary] = useState("");
  const [notes, setNotes] = useState("");
  const [combatants, setCombatants] = useState<EncounterCombatant[]>([]);
  const [sortByInit, setSortByInit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadEncounterDetail = useCallback(
    async (slug: string) => {
      setError(null);
      try {
        const detail = await getEncounter(campaignSlug, slug);
        setActiveSlug(detail.slug);
        setName(detail.name);
        setDifficulty(detail.difficulty);
        setSessionSlug(detail.session_slug ?? "");
        setTheme(detail.theme ?? "");
        setBudgetTarget(detail.budget_target);
        setBudgetUsed(detail.budget_used);
        setPartySummary(detail.party_summary);
        setNotes(detail.notes);
        setCombatants(detail.combatants);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load encounter.");
      }
    },
    [campaignSlug]
  );

  const refreshLists = useCallback(async () => {
    const [encList, sessList, pcList] = await Promise.all([
      listEncounters(campaignSlug),
      listSessions(campaignSlug),
      listPCs(campaignSlug),
    ]);
    setSavedEncounters(encList);
    setSessions(sessList);
    setPcs(pcList);
    return encList;
  }, [campaignSlug]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      listEncounters(campaignSlug),
      listSessions(campaignSlug),
      listPCs(campaignSlug),
    ])
      .then(([encList, sessList, pcList]) => {
        if (cancelled) return;
        setSavedEncounters(encList);
        setSessions(sessList);
        setPcs(pcList);
        if (encList.length > 0) {
          void getEncounter(campaignSlug, encList[0].slug).then((detail) => {
            if (cancelled) return;
            setActiveSlug(detail.slug);
            setName(detail.name);
            setDifficulty(detail.difficulty);
            setSessionSlug(detail.session_slug ?? "");
            setTheme(detail.theme ?? "");
            setBudgetTarget(detail.budget_target);
            setBudgetUsed(detail.budget_used);
            setPartySummary(detail.party_summary);
            setNotes(detail.notes);
            setCombatants(detail.combatants);
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load encounters.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  function startNewEncounter() {
    setActiveSlug(null);
    setName(`New ${terms.encounter}`);
    setSessionSlug("");
    setBudgetTarget(0);
    setBudgetUsed(0);
    setPartySummary(pcs.length > 0 ? `${pcs.length} active ${terms.pcs}` : "");
    setNotes("");
    setCombatants([]);
    setStatusMsg(null);
  }

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await generateEncounter(campaignSlug, {
        difficulty,
        theme: theme.trim() || null,
        allow_ai_fallback: allowAiFallback,
      });
      setActiveSlug(null);
      setName(res.name);
      setBudgetTarget(res.budget_target);
      setBudgetUsed(res.budget_used);
      setPartySummary(res.party_summary);
      setNotes(res.notes);
      setCombatants(res.combatants);
      setStatusMsg(`Generated ${res.difficulty_label} encounter (${res.budget_used}/${res.budget_target}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate encounter.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const payload = {
        name: name.trim() || `Untitled ${terms.encounter}`,
        difficulty,
        session_slug: sessionSlug || null,
        theme: theme.trim() || null,
        budget_target: budgetTarget,
        budget_used: budgetUsed,
        party_summary: partySummary,
        combatants,
        notes,
      };
      const saved = activeSlug
        ? await updateEncounter(campaignSlug, activeSlug, payload)
        : await createEncounter(campaignSlug, payload);
      setActiveSlug(saved.slug);
      await refreshLists();
      setStatusMsg("Saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save encounter.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!activeSlug) return;
    setError(null);
    try {
      await deleteEncounter(campaignSlug, activeSlug);
      setConfirmDelete(false);
      const remaining = await refreshLists();
      if (remaining.length > 0) {
        void loadEncounterDetail(remaining[0].slug);
      } else {
        startNewEncounter();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete encounter.");
    }
  }

  function addCustomCombatant() {
    const id = `custom-${Date.now()}`;
    setCombatants((prev) => [
      ...prev,
      {
        instance_id: id,
        template_slug: null,
        label: `Combatant ${prev.length + 1}`,
        role: "Minion",
        threat_value: 1,
        hp_current: 10,
        hp_max: 10,
        defense: 12,
        attacks: [],
        statuses: [],
        initiative: null,
        stats: {},
        notes: "",
      },
    ]);
  }

  const displayedCombatants = useMemo(() => {
    if (!sortByInit) return combatants;
    return [...combatants].sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999));
  }, [combatants, sortByInit]);

  function adjustHp(instanceId: string, delta: number) {
    setCombatants((prev) =>
      prev.map((c) =>
        c.instance_id === instanceId
          ? { ...c, hp_current: Math.max(0, Math.min(c.hp_max, c.hp_current + delta)) }
          : c
      )
    );
  }

  function setInitiative(instanceId: string, raw: string) {
    const parsed = raw.trim() === "" ? null : Number(raw);
    setCombatants((prev) =>
      prev.map((c) =>
        c.instance_id === instanceId
          ? { ...c, initiative: Number.isNaN(parsed) ? null : parsed }
          : c
      )
    );
  }

  function addStatus(instanceId: string) {
    const tag = (statusDrafts[instanceId] ?? "").trim();
    if (!tag) return;
    setCombatants((prev) =>
      prev.map((c) =>
        c.instance_id === instanceId && !c.statuses.includes(tag)
          ? { ...c, statuses: [...c.statuses, tag] }
          : c
      )
    );
    setStatusDrafts((prev) => ({ ...prev, [instanceId]: "" }));
  }

  function removeStatus(instanceId: string, tag: string) {
    setCombatants((prev) =>
      prev.map((c) =>
        c.instance_id === instanceId
          ? { ...c, statuses: c.statuses.filter((s) => s !== tag) }
          : c
      )
    );
  }

  function duplicateCombatant(c: EncounterCombatant) {
    setCombatants((prev) => [
      ...prev,
      {
        ...c,
        instance_id: `${c.instance_id}-copy-${Date.now()}`,
        label: `${c.label} (Copy)`,
        statuses: [...c.statuses],
      },
    ]);
  }

  function removeCombatant(instanceId: string) {
    setCombatants((prev) => prev.filter((c) => c.instance_id !== instanceId));
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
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
          title={terms.encounters}
          countLabel={`${savedEncounters.length} saved · ${pcs.length} active ${terms.pcs}`}
          filterPlaceholder={`Filter ${terms.encounters.toLowerCase()}…`}
          items={savedEncounters}
          selectedId={activeSlug}
          onSelect={(slug) => void loadEncounterDetail(slug)}
          getItemKey={(e) => e.slug}
          getItemTitle={(e) => e.name}
          getItemSubline={(e) => `${e.difficulty} · ${e.combatant_count} combatants`}
          getItemBadge={(e) => (
            <span
              className="border px-1.5 py-0.5 text-[10px] uppercase tracking-wider"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {e.difficulty}
            </span>
          )}
          primaryAction={{ label: `New ${terms.encounter}`, onClick: startNewEncounter }}
          loading={loading}
          emptyListMessage={`No saved ${terms.encounters.toLowerCase()} yet.`}
          renderFolio={() => (
            <div className="mx-auto max-w-4xl space-y-5">
              {/* Party-balanced generator bar */}
              <section
                className="space-y-3 border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Swords className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--accent-primary)" }} />
                    <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      Party-Balanced Builder
                    </h3>
                  </div>
                  {partySummary && (
                    <span className="font-mono text-xs" style={{ color: "var(--text-muted)" }}>
                      {partySummary}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="border px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {DIFFICULTIES.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={theme}
                    onChange={(e) => setTheme(e.target.value)}
                    placeholder="Theme (e.g. undead, ambush)…"
                    className="min-w-[180px] flex-1 border px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />

                  <label className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                    <input
                      type="checkbox"
                      checked={allowAiFallback}
                      onChange={(e) => setAllowAiFallback(e.target.checked)}
                    />
                    AI fallback
                  </label>

                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerate()}
                    className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--accent-primary)",
                      borderColor: "var(--accent-hover)",
                      color: "#ffffff", // color-ok: white text on solid accent fill
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>{generating ? "Generating…" : "Generate"}</span>
                  </button>
                </div>

                {budgetTarget > 0 && (
                  <div className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
                    Budget: {budgetUsed} / {budgetTarget}
                  </div>
                )}
              </section>

              {/* Active encounter header & controls */}
              <section
                className="space-y-4 border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Encounter name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-w-[200px] flex-1 border px-3 py-1.5 text-base font-semibold"
                    style={{
                      fontFamily: "var(--font-display)",
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                  <select
                    aria-label="Linked session"
                    value={sessionSlug}
                    onChange={(e) => setSessionSlug(e.target.value)}
                    className="border px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <option value="">Unlinked</option>
                    {sessions.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.title}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="inline-flex cursor-pointer items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <Save className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>{saving ? "Saving…" : "Save"}</span>
                  </button>

                  {activeSlug && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      aria-label="Delete encounter"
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

                {statusMsg && <p className="text-xs" style={{ color: "var(--text-muted)" }}>{statusMsg}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Combatants ({combatants.length})
                  </h4>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setSortByInit((prev) => !prev)} className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1 text-xs" style={{ backgroundColor: sortByInit ? "var(--bg-elevated)" : "var(--bg-canvas)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)", borderRadius: "var(--radius-sm)" }}>
                      <ArrowDownUp className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>{sortByInit ? "Sorted by Init" : "Sort by Init"}</span>
                    </button>
                    <button type="button" onClick={addCustomCombatant} className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1 text-xs" style={{ backgroundColor: "var(--bg-canvas)", borderColor: "var(--border-subtle)", color: "var(--text-primary)", borderRadius: "var(--radius-sm)" }}>
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Add Combatant</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {displayedCombatants.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      No combatants yet. Generate an encounter or add combatants manually.
                    </p>
                  ) : (
                    displayedCombatants.map((c) => (
                      <CombatantCard
                        key={c.instance_id}
                        combatant={c}
                        statusDraft={statusDrafts[c.instance_id] ?? ""}
                        onStatusDraftChange={(val) =>
                          setStatusDrafts((prev) => ({ ...prev, [c.instance_id]: val }))
                        }
                        onSetInitiative={(val) => setInitiative(c.instance_id, val)}
                        onAdjustHp={(delta) => adjustHp(c.instance_id, delta)}
                        onDuplicate={() => duplicateCombatant(c)}
                        onRemove={() => removeCombatant(c.instance_id)}
                        onAddStatus={() => addStatus(c.instance_id)}
                        onRemoveStatus={(tag) => removeStatus(c.instance_id, tag)}
                      />
                    ))
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Encounter Notes
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="mt-1.5 w-full border p-2.5 text-sm font-normal"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    />
                  </label>
                </div>
              </section>

              {confirmDelete && (
                <ConfirmDialog
                  title={`Delete ${name}?`}
                  message="This permanently removes the saved encounter."
                  confirmLabel="Delete"
                  destructive
                  onCancel={() => setConfirmDelete(false)}
                  onConfirm={() => void handleDelete()}
                />
              )}
            </div>
          )}
        />
      </div>
    </div>
  );
}
