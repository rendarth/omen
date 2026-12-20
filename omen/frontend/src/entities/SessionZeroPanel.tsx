import { useEffect, useState } from "react";
import {
  createPC,
  listPCs,
  promoteAdHocCharacter,
  rollAdHocCharacter,
  synthesizeSessionZeroHooks,
  updateSession,
  type AdHocCharacterResponse,
  type PCSummary,
  type SessionDetail,
} from "../api";
import { StarterContentCards } from "./StarterContentCards";
import type { EntityContext } from "./types";
import { useTerms } from "../terminology";

const ACCENT_BTN_STYLE = {
  backgroundColor: "var(--accent-primary)",
  color: "var(--bg-canvas)",
};

interface SessionZeroPanelProps {
  detail: SessionDetail;
  ctx: EntityContext;
  onDetailUpdated?: (detail: SessionDetail) => void;
}

function appendText(existing: string, draft: string): string {
  const trimmedDraft = draft.trim();
  if (!trimmedDraft) return existing;
  const trimmedExisting = existing.trimEnd();
  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedDraft}` : trimmedDraft;
}

export function SessionZeroPanel({
  detail,
  ctx,
  onDetailUpdated,
}: SessionZeroPanelProps) {
  const terms = useTerms();
  const agents = ctx.synthesisAgents ?? [];
  const defaultAgentId =
    ctx.defaultSynthesisAgents?.hook_synthesis ?? agents[0]?.id ?? "";

  const [selectedAgentId, setSelectedAgentId] = useState<string>(defaultAgentId);
  const [hookPrompt, setHookPrompt] = useState("");
  const [hookDraft, setHookDraft] = useState("");
  const [synthesizingHooks, setSynthesizingHooks] = useState(false);
  const [appendingPrep, setAppendingPrep] = useState(false);
  const [hookError, setHookError] = useState<string | null>(null);
  const [hookSuccess, setHookSuccess] = useState<string | null>(null);

  // Starting Party (PCs) state
  const [pcs, setPcs] = useState<PCSummary[]>([]);
  const [pcName, setPcName] = useState("");
  const [pcLevel, setPcLevel] = useState("1");
  const [pcHpMax, setPcHpMax] = useState("10");
  const [creatingPc, setCreatingPc] = useState(false);
  const [rollingPc, setRollingPc] = useState(false);
  const [savingRolledPc, setSavingRolledPc] = useState(false);
  const [rolledPc, setRolledPc] = useState<AdHocCharacterResponse | null>(null);
  const [pcError, setPcError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listPCs(ctx.campaignSlug)
      .then((list) => {
        if (!cancelled) setPcs(list);
      })
      .catch(() => {
        // Ignore initial load errors
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug]);

  async function handleCreatePc(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = pcName.trim();
    if (!trimmed) return;
    setCreatingPc(true);
    setPcError(null);
    const parsedLevel = Number.parseInt(pcLevel, 10);
    const parsedHp = Number.parseInt(pcHpMax, 10);
    try {
      const created = await createPC(ctx.campaignSlug, {
        name: trimmed,
        active: true,
        level: Number.isNaN(parsedLevel) ? null : parsedLevel,
        hp_max: Number.isNaN(parsedHp) ? null : parsedHp,
        hp_current: Number.isNaN(parsedHp) ? null : parsedHp,
      });
      setPcs((prev) => [...prev, created]);
      setPcName("");
    } catch (err) {
      setPcError(err instanceof Error ? err.message : `Failed to create ${terms.pc}.`);
    } finally {
      setCreatingPc(false);
    }
  }

  async function handleRollPc() {
    setRollingPc(true);
    setPcError(null);
    try {
      const rolled = await rollAdHocCharacter(ctx.campaignSlug, {
        kind: "pc",
      });
      setRolledPc(rolled);
    } catch (err) {
      setPcError(err instanceof Error ? err.message : `Failed to roll ${terms.pc}.`);
    } finally {
      setRollingPc(false);
    }
  }

  async function handleSaveRolledPc() {
    if (!rolledPc) return;
    setSavingRolledPc(true);
    setPcError(null);
    try {
      const promoted = await promoteAdHocCharacter(ctx.campaignSlug, {
        kind: "pc",
        name: rolledPc.name,
        hp_current: rolledPc.hp_current,
        hp_max: rolledPc.hp_max,
        stats: rolledPc.stats,
        traits: rolledPc.traits,
        statuses: rolledPc.statuses,
      });
      const promotedPc = promoted.pc;
      if (promotedPc) {
        setPcs((prev) => [...prev, promotedPc]);
      }
      setRolledPc(null);
    } catch (err) {
      setPcError(err instanceof Error ? err.message : `Failed to save rolled ${terms.pc}.`);
    } finally {
      setSavingRolledPc(false);
    }
  }

  async function handleSynthesizeHooks() {
    setSynthesizingHooks(true);
    setHookError(null);
    setHookSuccess(null);
    try {
      const resp = await synthesizeSessionZeroHooks(ctx.campaignSlug, {
        prompt: hookPrompt.trim() || undefined,
        agent_id: selectedAgentId || undefined,
      });
      setHookDraft(resp.content);
    } catch (err) {
      setHookError(err instanceof Error ? err.message : "Failed to synthesize hooks.");
    } finally {
      setSynthesizingHooks(false);
    }
  }

  async function handleAppendToPrep() {
    if (!hookDraft.trim()) return;
    setAppendingPrep(true);
    setHookError(null);
    setHookSuccess(null);
    try {
      const updated = await updateSession(ctx.campaignSlug, detail.slug, {
        title: detail.title,
        session_number: detail.session_number,
        visibility: detail.visibility,
        tone_override: detail.tone_override,
        prep: appendText(detail.prep, hookDraft),
        play_log: detail.play_log,
        recap: detail.recap,
        dm_only_notes: detail.dm_only_notes,
      });
      onDetailUpdated?.(updated);
      setHookSuccess(`Appended hooks to ${terms.session} 0 Prep.`);
    } catch (err) {
      setHookError(
        err instanceof Error ? err.message : `Failed to update ${terms.session} 0 prep.`
      );
    } finally {
      setAppendingPrep(false);
    }
  }

  return (
    <section
      aria-label={`${terms.session} 0 Guided Workflow`}
      className="space-y-6 rounded-[var(--radius-sm)] border p-4"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="space-y-1">
        <h3 className="text-base font-semibold">{terms.session} 0 Guided Setup</h3>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Synthesize opening hooks, generate starter content preview cards, and assemble your starting party.
        </p>
      </div>

      {/* Section 1: Hook Synthesis */}
      <div className="space-y-3 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
        <h4 className="text-sm font-semibold">Hook Synthesis</h4>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>Synthesis Agent</span>
            <select
              aria-label="Synthesis Agent"
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {agents.length === 0 ? (
                <option value="">{terms.campaign} Default</option>
              ) : (
                agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block space-y-1 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>Hook Prompt (optional)</span>
            <input
              type="text"
              aria-label="Hook Prompt"
              value={hookPrompt}
              onChange={(e) => setHookPrompt(e.target.value)}
              placeholder="e.g., Focus on maritime mystery"
              className="w-full rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSynthesizeHooks()}
            disabled={synthesizingHooks}
            className="rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium"
            style={ACCENT_BTN_STYLE}
          >
            {synthesizingHooks ? "Synthesizing..." : "Synthesize Hooks"}
          </button>
          {hookDraft.trim() && (
            <button
              type="button"
              onClick={() => void handleAppendToPrep()}
              disabled={appendingPrep}
              className="rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              {appendingPrep ? "Appending..." : `Append to ${terms.session} 0 Prep`}
            </button>
          )}
        </div>

        {hookError && (
          <p role="alert" className="text-xs text-red-400">
            {hookError}
          </p>
        )}
        {hookSuccess && (
          <p className="text-xs text-emerald-400">{hookSuccess}</p>
        )}

        {hookDraft !== "" && (
          <label className="block space-y-1 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>
              Hook Draft (editable — not persisted until appended)
            </span>
            <textarea
              aria-label="Hook Draft"
              rows={5}
              value={hookDraft}
              onChange={(e) => setHookDraft(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border p-2 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </label>
        )}
      </div>

      {/* Section 2: Starter Content Generator */}
      <StarterContentCards
        campaignSlug={ctx.campaignSlug}
        selectedAgentId={selectedAgentId || undefined}
      />

      {/* Section 3: Starting Party (PCs) */}
      <div
        className="space-y-3 border-t pt-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Starting Party ({terms.pcs})</h4>
          <button
            type="button"
            onClick={() => void handleRollPc()}
            disabled={rollingPc}
            className="rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {rollingPc ? "Rolling..." : `Roll Random ${terms.pc}`}
          </button>
        </div>

        <form onSubmit={(e) => void handleCreatePc(e)} className="flex flex-wrap items-end gap-2">
          <label className="min-w-[160px] flex-1 space-y-1 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>{terms.pc} Name</span>
            <input
              type="text"
              aria-label={`${terms.pc} Name`}
              value={pcName}
              onChange={(e) => setPcName(e.target.value)}
              placeholder="Character name"
              className="w-full rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </label>
          <label className="w-20 space-y-1 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>Level</span>
            <input
              type="number"
              aria-label="Level"
              value={pcLevel}
              onChange={(e) => setPcLevel(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </label>
          <label className="w-24 space-y-1 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>Max HP</span>
            <input
              type="number"
              aria-label="Max HP"
              value={pcHpMax}
              onChange={(e) => setPcHpMax(e.target.value)}
              className="w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </label>
          <button
            type="submit"
            disabled={creatingPc || !pcName.trim()}
            className="rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium"
            style={ACCENT_BTN_STYLE}
          >
            {creatingPc ? "Adding..." : `Add ${terms.pc}`}
          </button>
        </form>

        {pcError && (
          <p role="alert" className="text-xs text-red-400">
            {pcError}
          </p>
        )}

        {rolledPc && (
          <div
            className="space-y-2 rounded-[var(--radius-sm)] border p-3 text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{rolledPc.name}</span>
              {rolledPc.hp_max != null && (
                <span style={{ color: "var(--text-secondary)" }}>
                  HP {rolledPc.hp_current ?? rolledPc.hp_max}/{rolledPc.hp_max}
                </span>
              )}
            </div>
            {Object.keys(rolledPc.stats).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {Object.entries(rolledPc.stats).map(([k, v]) => (
                  <span key={k} className="font-mono">
                    {k}: {String(v)}
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={savingRolledPc}
                onClick={() => void handleSaveRolledPc()}
                className="rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium"
                style={ACCENT_BTN_STYLE}
              >
                {savingRolledPc ? "Saving..." : `Save Rolled ${terms.pc}`}
              </button>
              <button
                type="button"
                onClick={() => setRolledPc(null)}
                className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Discard Roll
              </button>
            </div>
          </div>
        )}

        {pcs.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {pcs.map((pc) => (
              <li
                key={pc.slug}
                className="flex items-center justify-between rounded-[var(--radius-sm)] border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <span className="font-medium">{pc.name}</span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {pc.level != null ? `Lv ${pc.level}` : ""}
                  {pc.hp_max != null ? ` · HP ${pc.hp_current ?? pc.hp_max}/${pc.hp_max}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs italic" style={{ color: "var(--text-muted)" }}>
            No {terms.pcs} in the starting party yet.
          </p>
        )}
      </div>
    </section>
  );
}
