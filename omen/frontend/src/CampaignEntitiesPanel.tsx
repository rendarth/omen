import { useEffect, useState } from "react";
import {
  type StatFieldSchema,
  type SynthesisAgent,
  type SynthesisRole,
  listTTSProviders,
} from "./api";
import { NpcFolioWorkspace } from "./entities/NpcFolio";
import { PcFolioWorkspace } from "./entities/PcFolio";
import { PlotThreadFolioWorkspace } from "./entities/PlotThreadFolio";
import { QuestFolioWorkspace } from "./entities/QuestFolio";
import { SessionFolioWorkspace } from "./entities/SessionFolio";
import type { EntityContext, EntityTab } from "./entities/types";

interface CampaignEntitiesPanelProps {
  campaignSlug: string;
  controlledTab?: EntityTab;
  statSchema?: StatFieldSchema[];
  initialSelectedSlug?: string | null;
  synthesisAgents?: SynthesisAgent[];
  campaignDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  profileDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  defaultSynthesisAgents?: Partial<Record<SynthesisRole, string>>;
  liveMode?: boolean;
}

const VOICE_PROVIDERS = ["local", "kokoro", "piper", "elevenlabs", "openai"];

export function CampaignEntitiesPanel({
  campaignSlug,
  controlledTab,
  statSchema,
  initialSelectedSlug,
  synthesisAgents,
  campaignDefaultAgents,
  profileDefaultAgents,
  defaultSynthesisAgents,
  liveMode,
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
    statSchema,
    synthesisAgents,
    campaignDefaultAgents,
    profileDefaultAgents,
    defaultSynthesisAgents,
  };

  // `key` resets all workspace state when the campaign or tab changes.
  const key = `${campaignSlug}:${tab}`;
  if (tab === "pcs") {
    return <PcFolioWorkspace key={key} ctx={ctx} initialSelectedSlug={initialSelectedSlug} />;
  }
  if (tab === "npcs") {
    return <NpcFolioWorkspace key={key} ctx={ctx} initialSelectedSlug={initialSelectedSlug} />;
  }
  if (tab === "plot-threads") {
    return (
      <PlotThreadFolioWorkspace
        key={key}
        ctx={ctx}
        initialSelectedSlug={initialSelectedSlug}
      />
    );
  }
  if (tab === "quests") {
    return (
      <QuestFolioWorkspace
        key={key}
        ctx={ctx}
        initialSelectedSlug={initialSelectedSlug}
      />
    );
  }
  return (
    <SessionFolioWorkspace
      key={key}
      ctx={ctx}
      initialSelectedSlug={initialSelectedSlug}
      liveMode={liveMode}
    />
  );
}
