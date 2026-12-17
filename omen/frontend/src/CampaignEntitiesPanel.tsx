import { useEffect, useState } from "react";
import { type StatFieldSchema, listTTSProviders } from "./api";
import { EntityWorkspace } from "./entities/EntityWorkspace";
import { npcKind, pcKind, sessionKind, threadKind } from "./entities/entityKinds";
import type { EntityContext, EntityTab } from "./entities/types";

interface CampaignEntitiesPanelProps {
  campaignSlug: string;
  controlledTab?: EntityTab;
  statSchema?: StatFieldSchema[];
}

const VOICE_PROVIDERS = ["local", "kokoro", "piper", "elevenlabs", "openai"];

export function CampaignEntitiesPanel({
  campaignSlug,
  controlledTab,
  statSchema,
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
  };

  // `key` resets all workspace state when the campaign or tab changes.
  const key = `${campaignSlug}:${tab}`;
  if (tab === "pcs") return <EntityWorkspace key={key} kind={pcKind} ctx={ctx} />;
  if (tab === "npcs") return <EntityWorkspace key={key} kind={npcKind} ctx={ctx} />;
  if (tab === "plot-threads") {
    return <EntityWorkspace key={key} kind={threadKind} ctx={ctx} />;
  }
  return <EntityWorkspace key={key} kind={sessionKind} ctx={ctx} />;
}
