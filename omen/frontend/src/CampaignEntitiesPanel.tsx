import { useEffect, useState } from "react";
import { listTTSProviders } from "./api";
import { resolveTerm } from "./terminology";
import { EntityWorkspace } from "./entities/EntityWorkspace";
import { npcKind, sessionKind, threadKind } from "./entities/entityKinds";
import type { EntityContext, EntityTab } from "./entities/types";

interface CampaignEntitiesPanelProps {
  campaignSlug: string;
  terminology?: Record<string, string>;
  controlledTab?: EntityTab;
}

const VOICE_PROVIDERS = ["local", "kokoro", "piper", "elevenlabs", "openai"];

export function CampaignEntitiesPanel({
  campaignSlug,
  terminology,
  controlledTab,
}: CampaignEntitiesPanelProps) {
  const tab: EntityTab = controlledTab ?? "sessions";
  const [voiceProviders, setVoiceProviders] = useState<string[]>(VOICE_PROVIDERS);

  useEffect(() => {
    void listTTSProviders()
      .then((providers) => {
        if (providers.length > 0) setVoiceProviders(providers);
      })
      .catch(() => {
        // Keep fallback VOICE_PROVIDERS if endpoint is unreachable
      });
  }, []);

  const ctx: EntityContext = {
    campaignSlug,
    voiceProviders,
    labels: {
      sessions: {
        singular: resolveTerm(terminology, "session"),
        plural: resolveTerm(terminology, "sessions"),
      },
      npcs: {
        singular: resolveTerm(terminology, "npc"),
        plural: resolveTerm(terminology, "npcs"),
      },
      "plot-threads": {
        singular: resolveTerm(terminology, "plot_thread"),
        plural: resolveTerm(terminology, "plot_threads"),
      },
    },
  };

  // `key` resets all workspace state when the campaign or tab changes.
  const key = `${campaignSlug}:${tab}`;
  if (tab === "npcs") return <EntityWorkspace key={key} kind={npcKind} ctx={ctx} />;
  if (tab === "plot-threads") {
    return <EntityWorkspace key={key} kind={threadKind} ctx={ctx} />;
  }
  return <EntityWorkspace key={key} kind={sessionKind} ctx={ctx} />;
}
