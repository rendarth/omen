import { useEffect, useState } from "react";
import {
  getNPC,
  listNPCs,
  synthesizeSessionZeroHooks,
  updateNPC,
  updateSession,
  type NPCDetail,
  type NPCSummary,
  type SessionDetail,
} from "../api";
import { SessionZeroPcSection } from "./SessionZeroPcSection";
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

  // Starter NPCs quick-tweak before Session 1
  const [npcs, setNpcs] = useState<NPCSummary[]>([]);
  const [editingNpc, setEditingNpc] = useState<NPCDetail | null>(null);
  const [savingNpc, setSavingNpc] = useState(false);
  const [npcError, setNpcError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listNPCs(ctx.campaignSlug)
      .then((list) => {
        if (!cancelled) setNpcs(list);
      })
      .catch(() => {
        // Ignore initial load errors
      });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug]);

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

  async function handleOpenNpcTweak(slug: string) {
    setNpcError(null);
    try {
      const npc = await getNPC(ctx.campaignSlug, slug);
      setEditingNpc(npc);
    } catch (err) {
      setNpcError(err instanceof Error ? err.message : `Failed to load ${terms.npc}.`);
    }
  }

  async function handleSaveNpcTweak(e: React.FormEvent) {
    e.preventDefault();
    if (!editingNpc) return;
    setSavingNpc(true);
    setNpcError(null);
    try {
      const updated = await updateNPC(ctx.campaignSlug, editingNpc.slug, {
        name: editingNpc.name,
        role: editingNpc.role,
        visibility: editingNpc.visibility,
        voice: editingNpc.voice,
        relationships: editingNpc.relationships,
        public_knowledge: editingNpc.public_knowledge,
        dm_only_notes: editingNpc.dm_only_notes,
        disposition: editingNpc.disposition,
        resistance: editingNpc.resistance,
        social_stats: editingNpc.social_stats,
        roleplay_posture: editingNpc.roleplay_posture,
      });
      setNpcs((prev) =>
        prev.map((item) =>
          item.slug === updated.slug
            ? { ...item, name: updated.name, role: updated.role }
            : item
        )
      );
      setEditingNpc(null);
    } catch (err) {
      setNpcError(err instanceof Error ? err.message : `Failed to update ${terms.npc}.`);
    } finally {
      setSavingNpc(false);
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
      <SessionZeroPcSection campaignSlug={ctx.campaignSlug} />

      {/* Section 4: Starter NPCs — Tweak Before Session 1 */}
      <div
        className="space-y-3 border-t pt-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <h4 className="text-sm font-semibold">
          Starter {terms.npcs} (Tweak Before {terms.session} 1)
        </h4>
        {npcError && (
          <p role="alert" className="text-xs text-red-400">
            {npcError}
          </p>
        )}
        {editingNpc && (
          <form
            onSubmit={(e) => void handleSaveNpcTweak(e)}
            className="space-y-2 rounded-[var(--radius-sm)] border p-3 text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                aria-label={`Edit ${terms.npc} Name`}
                value={editingNpc.name}
                onChange={(e) =>
                  setEditingNpc({ ...editingNpc, name: e.target.value })
                }
                className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
              <input
                type="text"
                aria-label={`Edit ${terms.npc} Role`}
                value={editingNpc.role}
                onChange={(e) =>
                  setEditingNpc({ ...editingNpc, role: e.target.value })
                }
                className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                aria-label={`Edit ${terms.npc} Disposition`}
                value={editingNpc.disposition ?? ""}
                placeholder="Disposition"
                onChange={(e) =>
                  setEditingNpc({
                    ...editingNpc,
                    disposition: e.target.value || null,
                  })
                }
                className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
              <input
                type="text"
                aria-label={`Edit ${terms.npc} Resistance`}
                value={editingNpc.resistance ?? ""}
                placeholder="Resistance"
                onChange={(e) =>
                  setEditingNpc({
                    ...editingNpc,
                    resistance: e.target.value || null,
                  })
                }
                className="w-full rounded-[var(--radius-sm)] border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>
            <textarea
              rows={2}
              aria-label={`Edit ${terms.npc} Public Knowledge`}
              value={editingNpc.public_knowledge}
              onChange={(e) =>
                setEditingNpc({ ...editingNpc, public_knowledge: e.target.value })
              }
              className="w-full rounded-[var(--radius-sm)] border p-2 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingNpc}
                className="rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium"
                style={ACCENT_BTN_STYLE}
              >
                {savingNpc ? "Saving..." : `Save ${terms.npc}`}
              </button>
              <button
                type="button"
                onClick={() => setEditingNpc(null)}
                className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {npcs.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {npcs.map((npc) => (
              <li
                key={npc.slug}
                className="flex items-center justify-between rounded-[var(--radius-sm)] border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div>
                  <span className="font-medium">{npc.name}</span>
                  {npc.role && (
                    <span
                      className="ml-2"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {npc.role}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleOpenNpcTweak(npc.slug)}
                  className="rounded-[var(--radius-sm)] border px-2 py-0.5 text-xs"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  Tweak
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs italic" style={{ color: "var(--text-muted)" }}>
            No {terms.npcs} saved yet — generate and save starter {terms.npcs} above to tweak them here.
          </p>
        )}
      </div>
    </section>
  );
}
