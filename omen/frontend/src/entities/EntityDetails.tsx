import { NPCDialogueBox } from "../NPCDialogueBox";
import { SynthesisBox } from "../SynthesisBox";
import {
  generateNextSession,
  getCampaign,
  getCredentials,
  getEffectiveLlmConfig,
  listOllamaModels,
  updatePlotThread,
  updateSession,
  type NPCDetail,
  type PlotThreadDetail,
  type SessionDetail,
} from "../api";
import {
  DMOnlyBlock,
  DMOnlyCard,
  EditorialSection,
  PRIMARY_BTN_STYLE,
  SelectField,
  SpoilerGateCallout,
} from "./ui";
import { Plus, Sparkles } from "lucide-react";
import type { DetailProps } from "./types";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTerms } from "../terminology";

const PROVIDER_DEFAULT_MODELS: Record<string, string[]> = {
  anthropic: ["anthropic/claude-sonnet-4-20250514"],
  openai: ["openai/gpt-4o"],
  gemini: ["gemini/gemini-2.5-pro", "gemini/gemini-2.5-flash"],
  openrouter: ["openrouter/anthropic/claude-sonnet-4"],
};

function appendDmNotes(existing: string, draft: string): string {
  const trimmedDraft = draft.trim();
  if (!trimmedDraft) return existing;
  const trimmedExisting = existing.trimEnd();
  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedDraft}` : trimmedDraft;
}

export function SessionView({
  detail,
  ctx,
  onGenerateNextSession,
  onDetailUpdated,
}: DetailProps<SessionDetail>) {
  const terms = useTerms();
  const label = terms.session;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [instructions, setInstructions] = useState("");
  const [defaultModel, setDefaultModel] = useState<string | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);

  // Resolve the configured synthesis model and available models/providers for
  // this campaign's System Profile so the generator defaults to synthesis and
  // lets the DM pick an alternative.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getCampaign(ctx.campaignSlug)
        .then((campaign) => getEffectiveLlmConfig(campaign.system_profile))
        .catch(() => null),
      getCredentials().catch(() => ({ providers: {} as Record<string, boolean> })),
      listOllamaModels().catch(() => []),
    ]).then(([config, creds, ollamaModels]) => {
      if (cancelled) return;
      const options: string[] = [];
      const add = (m: string | undefined | null) => {
        if (m && !options.includes(m)) options.push(m);
      };
      if (config) {
        setDefaultModel(config.synthesis);
        add(config.synthesis);
        add(config.npc_dialogue);
      }
      for (const [provider, configured] of Object.entries(creds.providers)) {
        if (!configured) continue;
        for (const m of PROVIDER_DEFAULT_MODELS[provider] ?? []) {
          add(m);
        }
      }
      for (const ollama of ollamaModels) {
        add(`ollama/${ollama.name}`);
      }
      setAvailableModels(options);
    });
    return () => {
      cancelled = true;
    };
  }, [ctx.campaignSlug]);

  const modelOptions = useMemo(() => {
    if (availableModels.length > 0) return availableModels;
    return defaultModel ? [defaultModel] : [];
  }, [availableModels, defaultModel]);

  const handleGenerate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const created = await generateNextSession(ctx.campaignSlug, {
        previous_session_slug: detail.slug,
        model: model || undefined,
        instructions,
      });
      setDialogOpen(false);
      setModel("");
      setInstructions("");
      onGenerateNextSession?.(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to generate next ${terms.session}.`
      );
    } finally {
      setLoading(false);
    }
  }, [ctx.campaignSlug, detail.slug, terms.session, model, instructions, onGenerateNextSession]);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <div className="space-y-5">
        <EditorialSection
          heading={`Pre-${label} Prep`}
          content={detail.prep}
          emptyLabel="No prep notes recorded."
        />
        <EditorialSection
          heading="Live Play Log"
          content={detail.play_log}
          emptyLabel="No play log entries yet."
        />
        <EditorialSection
          heading={`Post-${label} Recap`}
          content={detail.recap}
          emptyLabel="No recap written yet."
        />

        {/* Generate Next Session */}
        <section
        className="border p-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-md)",
        }}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4
            className="text-sm font-semibold"
            style={{
              fontFamily: "var(--font-display)",
              color: "var(--text-primary)",
            }}
          >
            Generate Next {terms.session}
          </h4>
          <button
            type="button"
            onClick={() => {
              setDialogOpen(true);
              setModel(defaultModel ?? "");
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            {loading ? `Generating ${terms.session}...` : `Generate Next ${terms.session}`}
          </button>
        </div>

        {dialogOpen && (
          <div className="mt-4 space-y-3">
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Draft the next {terms.session}&rsquo;s Prep from the previous{" "}
              {terms.session} and active {terms.plot_threads}, then open it in
              the editor.
            </p>

            <SelectField
              id="generate-next-model"
              label="Model"
              value={model || defaultModel || ""}
              options={modelOptions}
              onChange={(value) => setModel(value || "")}
            />

            <div>
              <label
                htmlFor="generate-next-instructions"
                className="mb-1 block text-xs font-medium"
              >
                Steering Prompt (optional)
              </label>
              <textarea
                id="generate-next-instructions"
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. focus on the thieves&rsquo; guild ambush"
                className="w-full border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "var(--radius-sm)",
                }}
              />
            </div>

            {error && (
              <p className="text-xs" style={{ color: "var(--danger)" }}>
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDialogOpen(false);
                  setError(null);
                }}
                className="border px-3 py-1.5 text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading}
                className="px-4 py-1.5 text-xs font-medium"
                style={{
                  ...PRIMARY_BTN_STYLE,
                  opacity: loading ? 0.6 : 1,
                }}
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                {loading ? "Generating..." : "Generate"}
              </button>
            </div>
          </div>
        )}
      </section>
      </div>

      <DMOnlyCard notes={detail.dm_only_notes}>
        <SynthesisBox
          key={`session-${ctx.campaignSlug}-${detail.slug}`}
          campaignSlug={ctx.campaignSlug}
          entityType="session"
          entitySlug={detail.slug}
          onAppendToDmNotes={async (draft) => {
            const updated = await updateSession(ctx.campaignSlug, detail.slug, {
              title: detail.title,
              session_number: detail.session_number,
              visibility: detail.visibility,
              prep: detail.prep,
              play_log: detail.play_log,
              recap: detail.recap,
              dm_only_notes: appendDmNotes(detail.dm_only_notes, draft),
            });
            onDetailUpdated?.(updated);
          }}
        />
      </DMOnlyCard>
    </div>
  );
}

export function NpcView({ detail, ctx }: DetailProps<NPCDetail>) {
  const terms = useTerms();
  return (
    <div className="space-y-5">
      <div
        className="flex flex-wrap gap-x-6 gap-y-2 border px-3.5 py-2.5 text-xs"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        <div>
          <span style={{ color: "var(--text-muted)" }}>Role: </span>
          <span>{detail.role || "Unassigned"}</span>
        </div>
        <div>
          <span style={{ color: "var(--text-muted)" }}>TTS Provider: </span>
          <span className="font-mono">{detail.voice.provider}</span>
        </div>
        <div>
          <span style={{ color: "var(--text-muted)" }}>Voice ID: </span>
          <span className="font-mono">{detail.voice.voice_id || "default"}</span>
        </div>
      </div>
      <div className="space-y-1.5">
        <h4
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Relationships
        </h4>
        {detail.relationships.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {detail.relationships.map((rel, idx) => (
              <li key={idx}>{rel}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm italic" style={{ color: "var(--text-muted)" }}>
            No relationships recorded.
          </p>
        )}
      </div>
      <EditorialSection
        heading="Public Knowledge"
        content={detail.public_knowledge}
        emptyLabel="No public knowledge recorded."
      />
      <DMOnlyBlock content={detail.dm_only_notes} />
      {detail.visibility === "public" || detail.visibility === `npc:${detail.slug}` ? (
        <NPCDialogueBox
          key={`${ctx.campaignSlug}:${detail.slug}`}
          campaignSlug={ctx.campaignSlug}
          npcSlug={detail.slug}
          npcName={detail.name}
        />
      ) : (
        <SpoilerGateCallout
          pillLabel="Spoiler Gate"
          headerText={`Live ${terms.npc} Dialogue Unavailable`}
        >
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            This {terms.npc} has visibility{" "}
            <code className="font-mono text-xs">{detail.visibility}</code> and is hidden from
            itself by the Spoiler Gate. Set visibility to{" "}
            <code className="font-mono text-xs">public</code> or{" "}
            <code className="font-mono text-xs">{`npc:${detail.slug}`}</code> to enable live
            dialogue.
          </p>
        </SpoilerGateCallout>
      )}
    </div>
  );
}

export function ThreadView({
  detail,
  ctx,
  onDetailUpdated,
}: DetailProps<PlotThreadDetail>) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <div className="space-y-5">
        <div className="text-xs">
          <span style={{ color: "var(--text-muted)" }}>Status: </span>
          <span
            className="border px-2 py-0.5 font-mono uppercase"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {detail.status}
          </span>
        </div>
        <EditorialSection
          heading="What Happened"
          content={detail.what_happened}
          emptyLabel="Nothing logged yet."
        />
        <EditorialSection
          heading="Active Tensions"
          content={detail.active_tensions}
          emptyLabel="No active tensions recorded."
        />
        <EditorialSection
          heading="What Might Happen"
          content={detail.what_might_happen}
          emptyLabel="No future developments drafted."
        />
      </div>

      <DMOnlyCard notes={detail.dm_only_notes}>
        <SynthesisBox
          key={`thread-${ctx.campaignSlug}-${detail.slug}`}
          campaignSlug={ctx.campaignSlug}
          entityType="plot-thread"
          entitySlug={detail.slug}
          onAppendToDmNotes={async (draft) => {
            const updated = await updatePlotThread(ctx.campaignSlug, detail.slug, {
              title: detail.title,
              status: detail.status,
              visibility: detail.visibility,
              what_happened: detail.what_happened,
              active_tensions: detail.active_tensions,
              what_might_happen: detail.what_might_happen,
              dm_only_notes: appendDmNotes(detail.dm_only_notes, draft),
            });
            onDetailUpdated?.(updated);
          }}
        />
      </DMOnlyCard>
    </div>
  );
}
