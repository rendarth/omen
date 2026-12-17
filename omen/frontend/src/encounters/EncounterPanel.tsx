import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  Copy,
  Plus,
  Save,
  Sparkles,
  Swords,
  Trash2,
} from "lucide-react";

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
import { useTerms } from "../terminology";

interface EncounterPanelProps {
  campaignSlug: string;
}

const DEFAULT_DIFFICULTIES = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
  { value: "deadly", label: "Deadly" },
];

export function EncounterPanel({ campaignSlug }: EncounterPanelProps) {
  const terms = useTerms();
  const [savedEncounters, setSavedEncounters] = useState<EncounterSummary[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [pcs, setPcs] = useState<PCSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Generator controls
  const [difficulty, setDifficulty] = useState("medium");
  const [theme, setTheme] = useState("");
  const [allowAiFallback, setAllowAiFallback] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Active encounter editor/tracker state
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [name, setName] = useState("New Encounter");
  const [sessionSlug, setSessionSlug] = useState<string>("");
  const [budgetTarget, setBudgetTarget] = useState(0);
  const [budgetUsed, setBudgetUsed] = useState(0);
  const [partySummary, setPartySummary] = useState("");
  const [notes, setNotes] = useState("");
  const [combatants, setCombatants] = useState<EncounterCombatant[]>([]);
  const [sortByInit, setSortByInit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({});

  const refreshLists = useCallback(async () => {
    const [encList, sessList, pcList] = await Promise.all([
      listEncounters(campaignSlug),
      listSessions(campaignSlug),
      listPCs(campaignSlug),
    ]);
    setSavedEncounters(encList);
    setSessions(sessList);
    setPcs(pcList);
  }, [campaignSlug]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listEncounters(campaignSlug),
      listSessions(campaignSlug),
      listPCs(campaignSlug),
    ])
      .then(([encList, sessList, pcList]) => {
        if (cancelled) return;
        setSavedEncounters(encList);
        setSessions(sessList);
        setPcs(pcList);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load encounters");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  const activePcCount = useMemo(
    () => pcs.filter((pc) => pc.active).length,
    [pcs]
  );

  const displayedCombatants = useMemo(() => {
    if (!sortByInit) return combatants;
    return [...combatants].sort((a, b) => {
      const ai = a.initiative ?? -999;
      const bi = b.initiative ?? -999;
      return bi - ai;
    });
  }, [combatants, sortByInit]);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    setStatusMsg(null);
    try {
      const result = await generateEncounter(campaignSlug, {
        difficulty,
        theme: theme.trim() || null,
        allow_ai_fallback: allowAiFallback,
      });
      setActiveSlug(null);
      setName(result.name);
      setBudgetTarget(result.budget_target);
      setBudgetUsed(result.budget_used);
      setPartySummary(result.party_summary);
      setNotes(result.notes);
      setCombatants(result.combatants);
      setStatusMsg(
        result.used_ai_fallback
          ? "Generated encounter with AI fallback."
          : `Generated ${result.combatants.length} combatant(s).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate encounter");
    } finally {
      setGenerating(false);
    }
  }

  async function handleLoadEncounter(slug: string) {
    setError(null);
    setStatusMsg(null);
    try {
      const detail = await getEncounter(campaignSlug, slug);
      setActiveSlug(detail.slug);
      setName(detail.name);
      setDifficulty(detail.difficulty);
      setTheme(detail.theme ?? "");
      setSessionSlug(detail.session_slug ?? "");
      setBudgetTarget(detail.budget_target);
      setBudgetUsed(detail.budget_used);
      setPartySummary(detail.party_summary);
      setNotes(detail.notes);
      setCombatants(detail.combatants);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load encounter");
    }
  }

  async function handleSave() {
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    const payload = {
      name: name.trim(),
      difficulty,
      session_slug: sessionSlug || null,
      theme: theme.trim() || null,
      budget_target: budgetTarget,
      budget_used: budgetUsed,
      party_summary: partySummary,
      combatants,
      notes,
    };
    try {
      const saved = activeSlug
        ? await updateEncounter(campaignSlug, activeSlug, payload)
        : await createEncounter(campaignSlug, payload);
      setActiveSlug(saved.slug);
      setStatusMsg("Encounter saved.");
      await refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save encounter");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(slug: string) {
    setError(null);
    try {
      await deleteEncounter(campaignSlug, slug);
      if (activeSlug === slug) {
        setActiveSlug(null);
        setCombatants([]);
      }
      await refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete encounter");
    }
  }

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
          ? { ...c, initiative: parsed !== null && !Number.isNaN(parsed) ? parsed : null }
          : c
      )
    );
  }

  function addStatus(instanceId: string) {
    const text = (statusDrafts[instanceId] ?? "").trim();
    if (!text) return;
    setCombatants((prev) =>
      prev.map((c) =>
        c.instance_id === instanceId && !c.statuses.includes(text)
          ? { ...c, statuses: [...c.statuses, text] }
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

  function duplicateCombatant(combatant: EncounterCombatant) {
    const copyId = `${combatant.instance_id}-copy-${Date.now()}`;
    setCombatants((prev) => [
      ...prev,
      {
        ...combatant,
        instance_id: copyId,
        label: `${combatant.label} (copy)`,
        statuses: [...combatant.statuses],
      },
    ]);
  }

  function removeCombatant(instanceId: string) {
    setCombatants((prev) => prev.filter((c) => c.instance_id !== instanceId));
  }

  function addBlankCombatant() {
    const idx = combatants.length + 1;
    setCombatants((prev) => [
      ...prev,
      {
        instance_id: `custom-${Date.now()}-${idx}`,
        template_slug: null,
        label: `Combatant #${idx}`,
        role: "foe",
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

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex items-center gap-3">
          <Swords className="w-6 h-6 text-[var(--accent-primary)]" strokeWidth={1.75} />
          <div>
            <h1 className="text-2xl font-serif font-semibold">Encounters</h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Active Party: {activePcCount} active PCs
              {partySummary ? ` · ${partySummary}` : ""}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded border border-red-500/40 bg-red-500/10 text-sm text-red-200">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded border border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Generator Controls */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Difficulty</span>
            <select
              aria-label="Difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              {DEFAULT_DIFFICULTIES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Theme / Tags</span>
            <input
              aria-label="Theme"
              type="text"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="e.g. goblin, undead, cultist"
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </label>

          <div className="flex items-end justify-between gap-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={allowAiFallback}
                onChange={(e) => setAllowAiFallback(e.target.checked)}
              />
              <span>AI / {terms.rulebooks} fallback</span>
            </label>

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="inline-flex items-center gap-2 rounded bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" strokeWidth={1.75} />
              {generating ? "Generating..." : "Generate Encounter"}
            </button>
          </div>
        </div>
      </section>

      {/* Active Combatant Tracker */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            aria-label="Encounter Name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="text-lg font-serif font-semibold bg-transparent border-b border-[var(--border-subtle)] px-1 py-0.5"
          />

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-[var(--text-secondary)]">Attach to {terms.session}</span>
              <select
                aria-label={`Attach to ${terms.session}`}
                value={sessionSlug}
                onChange={(e) => setSessionSlug(e.target.value)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-sm"
              >
                <option value="">Unassigned</option>
                {sessions.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setSortByInit((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:bg-[var(--bg-canvas)]"
            >
              <ArrowDownUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              {sortByInit ? "Sorted by Init" : "Sort by Init"}
            </button>

            <button
              type="button"
              onClick={addBlankCombatant}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:bg-[var(--bg-canvas)]"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              Add Combatant
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
              {saving ? "Saving..." : "Save Encounter"}
            </button>
          </div>
        </div>

        {budgetTarget > 0 && (
          <p className="text-xs text-[var(--text-secondary)]">
            Budget: {budgetUsed} / {budgetTarget}
          </p>
        )}

        {displayedCombatants.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)] py-6 text-center">
            No combatants yet. Generate an encounter or add a combatant manually.
          </p>
        ) : (
          <div className="space-y-3">
            {displayedCombatants.map((c) => (
              <div
                key={c.instance_id}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{c.label}</span>
                    {c.role && (
                      <span className="ml-2 text-xs text-[var(--text-secondary)]">
                        {c.role}
                      </span>
                    )}
                    {c.defense !== null && (
                      <span className="ml-2 text-xs text-[var(--text-secondary)]">
                        Def: {c.defense}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-xs">
                      <span>Init</span>
                      <input
                        aria-label={`Initiative for ${c.label}`}
                        type="number"
                        value={c.initiative ?? ""}
                        onChange={(e) => setInitiative(c.instance_id, e.target.value)}
                        className="w-14 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs"
                      />
                    </label>

                    <span className="font-mono text-sm font-semibold px-2">
                      {c.hp_current} / {c.hp_max} HP
                    </span>

                    {([-5, -1, 1, 5] as const).map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => adjustHp(c.instance_id, delta)}
                        className="rounded border border-[var(--border-subtle)] px-2 py-0.5 text-xs font-mono hover:bg-[var(--bg-surface)]"
                      >
                        {delta > 0 ? `+${delta}` : `${delta}`}
                      </button>
                    ))}

                    <button
                      type="button"
                      aria-label={`Duplicate ${c.label}`}
                      onClick={() => duplicateCombatant(c)}
                      className="rounded border border-[var(--border-subtle)] p-1 text-xs hover:bg-[var(--bg-surface)]"
                    >
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>

                    <button
                      type="button"
                      aria-label={`Remove ${c.label}`}
                      onClick={() => removeCombatant(c.instance_id)}
                      className="rounded border border-[var(--border-subtle)] p-1 text-xs text-red-400 hover:bg-[var(--bg-surface)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                {/* Statuses */}
                <div className="flex flex-wrap items-center gap-2">
                  {c.statuses.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-0.5 text-xs"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={`Remove status ${tag}`}
                        onClick={() => removeStatus(c.instance_id, tag)}
                        className="text-[var(--text-secondary)] hover:text-red-400"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    placeholder="Add status..."
                    value={statusDrafts[c.instance_id] ?? ""}
                    onChange={(e) =>
                      setStatusDrafts((prev) => ({
                        ...prev,
                        [c.instance_id]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addStatus(c.instance_id);
                      }
                    }}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs w-32"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Encounters */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Saved Encounters
        </h2>
        {loading ? (
          <p className="text-sm text-[var(--text-secondary)]">Loading...</p>
        ) : savedEncounters.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No saved encounters yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedEncounters.map((enc) => (
              <div
                key={enc.slug}
                className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <button
                  type="button"
                  onClick={() => void handleLoadEncounter(enc.slug)}
                  className="text-left flex-1"
                >
                  <div className="font-medium">{enc.name}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {enc.difficulty} · {enc.combatant_count} combatant(s)
                    {enc.session_slug ? ` · ${enc.session_slug}` : ""}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${enc.name}`}
                  onClick={() => void handleDelete(enc.slug)}
                  className="p-1.5 text-red-400 hover:opacity-80"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
