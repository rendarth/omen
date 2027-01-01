import { FormEvent, useEffect, useState } from "react";
import {
  attachSourcebookToCampaign,
  listCampaignSourcebooks,
  listSourcebooks,
  uploadSourcebook,
  type CampaignCreateInput,
  type CampaignDetail,
  type SourcebookSummary,
  type SynthesisAgent,
  type SynthesisRole,
  type SystemProfile,
  type ToneConfig,
} from "../api";
import { useTerms } from "../terminology";
import { NewCampaignStep1 } from "./NewCampaignStep1";
import { NewCampaignStep2 } from "./NewCampaignStep2";
import { NewCampaignStep3 } from "./NewCampaignStep3";

interface NewCampaignFormProps {
  onCreate: (input: CampaignCreateInput) => Promise<boolean>;
  onCreateDraft?: (input: CampaignCreateInput) => Promise<CampaignDetail | null>;
  onCompleteWizard?: (created: CampaignDetail) => Promise<void>;
  onCancel: () => void;
  onError: (message: string) => void;
  systemProfiles?: SystemProfile[];
  defaultSystemProfileId?: string;
  agents?: SynthesisAgent[];
  profileDefaults?: Partial<Record<SynthesisRole, string>>;
}

type WizardStep = 1 | 2 | 3;

function sliderTags(seriousness: number, grittiness: number): string[] {
  const tags: string[] = [];
  if (seriousness <= 30) tags.push("funny");
  else if (seriousness >= 70) tags.push("serious");
  if (grittiness <= 30) tags.push("outlandish");
  else if (grittiness >= 70) tags.push("gritty");
  return tags;
}

export function NewCampaignForm({
  onCreate,
  onCreateDraft,
  onCompleteWizard,
  onCancel,
  onError,
  systemProfiles = [],
  defaultSystemProfileId,
  agents = [],
  profileDefaults,
}: NewCampaignFormProps) {
  const terms = useTerms();
  const { campaign: campaignLabel } = terms;

  const [step, setStep] = useState<WizardStep>(1);

  // Step 1 — Basics
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [systemProfileId, setSystemProfileId] = useState(
    defaultSystemProfileId ?? systemProfiles[0]?.id ?? "dnd5e"
  );
  const [customProfileId, setCustomProfileId] = useState("");
  const [playerCount, setPlayerCount] = useState("4");
  const [sourcebooks, setSourcebooks] = useState<SourcebookSummary[]>([]);
  const [selectedSourcebookIds, setSelectedSourcebookIds] = useState<string[]>([]);
  const [campaignSourcebookIds, setCampaignSourcebookIds] = useState<string[]>([]);
  const [uploadingBook, setUploadingBook] = useState(false);

  // Step 2 — Tone & Vibe
  const [tone, setTone] = useState<ToneConfig>({ tags: [], vibe_note: "" });
  const [seriousness, setSeriousness] = useState(50);
  const [grittiness, setGrittiness] = useState(50);
  const [synthesisAgents, setSynthesisAgents] = useState<
    Partial<Record<SynthesisRole, string>>
  >({});
  const [submitting, setSubmitting] = useState(false);

  // Step 3 — Hook & Starter Content (operates on persisted campaign)
  const [createdCampaign, setCreatedCampaign] = useState<CampaignDetail | null>(null);
  const [hasAttachedSourcebook, setHasAttachedSourcebook] = useState(false);

  const selectedProfile =
    systemProfiles.find((p) => p.id === systemProfileId) ?? null;
  const effectiveAgents = selectedProfile?.synthesis_agents ?? agents;
  const effectiveDefaults =
    selectedProfile?.default_synthesis_agents ?? profileDefaults;

  useEffect(() => {
    let cancelled = false;
    void listSourcebooks()
      .then((books) => {
        if (!cancelled) setSourcebooks(books);
      })
      .catch(() => {
        // Non-blocking if library is empty or unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleSourcebook(id: string) {
    setSelectedSourcebookIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleInlineUpload(file: File | null) {
    if (!file) return;
    setUploadingBook(true);
    try {
      const uploaded = await uploadSourcebook(file, ["Adventure"]);
      setSourcebooks((prev) => [uploaded, ...prev]);
      setSelectedSourcebookIds((prev) => [...prev, uploaded.id]);
      if (createdCampaign) {
        await attachSourcebookToCampaign(createdCampaign.slug, uploaded.id);
        setCampaignSourcebookIds((prev) =>
          prev.includes(uploaded.id) ? prev : [...prev, uploaded.id]
        );
        setHasAttachedSourcebook(true);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to upload sourcebook.");
    } finally {
      setUploadingBook(false);
    }
  }

  async function handleAttachInStep3(sourcebookId: string) {
    if (!createdCampaign) return;
    try {
      await attachSourcebookToCampaign(createdCampaign.slug, sourcebookId);
      setCampaignSourcebookIds((prev) =>
        prev.includes(sourcebookId) ? prev : [...prev, sourcebookId]
      );
      setHasAttachedSourcebook(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to attach sourcebook.");
    }
  }

  function handleNextFromStep1() {
    if (!name.trim()) {
      onError(`${campaignLabel} name is required.`);
      return;
    }
    setStep(2);
  }

  async function handleCreateAtStep2(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      onError(`${campaignLabel} name is required.`);
      return;
    }
    setSubmitting(true);
    try {
      const mergedTags = Array.from(
        new Set([...tone.tags, ...sliderTags(seriousness, grittiness)])
      );
      const resolvedProfileId =
        systemProfileId === "__custom__"
          ? customProfileId.trim() || "generic"
          : systemProfileId;
      const payload: CampaignCreateInput = {
        name: name.trim(),
        description: description.trim(),
        system_profile: resolvedProfileId,
        default_tone: {
          tags: mergedTags,
          vibe_note: tone.vibe_note.trim(),
        },
      };
      if (Object.keys(synthesisAgents).length > 0) {
        payload.synthesis_agents = synthesisAgents;
      }

      if (!onCreateDraft || !onCompleteWizard) {
        await onCreate(payload);
        return;
      }

      const created = await onCreateDraft(payload);
      if (!created) return;

      for (const sbId of selectedSourcebookIds) {
        try {
          await attachSourcebookToCampaign(created.slug, sbId);
        } catch {
          // Best-effort attachment
        }
      }

      let resolvedBookIds = [...selectedSourcebookIds];
      try {
        const campaignBooks = await listCampaignSourcebooks(created.slug);
        if (campaignBooks.length > 0) {
          resolvedBookIds = Array.from(
            new Set([...resolvedBookIds, ...campaignBooks.map((b) => b.id)])
          );
        }
      } catch {
        // Best-effort lookup of inherited sourcebooks
      }

      setCreatedCampaign(created);
      setCampaignSourcebookIds(resolvedBookIds);
      setHasAttachedSourcebook(resolvedBookIds.length > 0);
      setStep(3);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="border p-6"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1
            className="text-2xl font-medium"
            style={{ fontFamily: "var(--font-display)" }}
          >
            New {campaignLabel} Wizard
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
            Step {step} of 3 —{" "}
            {step === 1
              ? "Basics & Sourcebook"
              : step === 2
              ? "Tone & Vibe"
              : "Hook & Starter Content"}
          </p>
        </div>
        <ol className="flex items-center gap-2 text-xs">
          {[
            { num: 1, label: "Basics" },
            { num: 2, label: "Tone" },
            { num: 3, label: "Starter Content" },
          ].map((s) => (
            <li
              key={s.num}
              className="rounded-[var(--radius-sm)] px-2 py-1 font-medium"
              style={{
                backgroundColor:
                  step === s.num ? "var(--accent-primary)" : "var(--bg-elevated)",
                color:
                  step === s.num ? "var(--bg-canvas)" : "var(--text-secondary)",
              }}
            >
              {s.num}. {s.label}
            </li>
          ))}
        </ol>
      </div>

      {step === 1 && (
        <NewCampaignStep1
          name={name}
          onNameChange={setName}
          systemProfileId={systemProfileId}
          onSystemProfileIdChange={setSystemProfileId}
          customProfileId={customProfileId}
          onCustomProfileIdChange={setCustomProfileId}
          systemProfiles={systemProfiles}
          playerCount={playerCount}
          onPlayerCountChange={setPlayerCount}
          description={description}
          onDescriptionChange={setDescription}
          sourcebooks={sourcebooks}
          selectedSourcebookIds={selectedSourcebookIds}
          uploadingBook={uploadingBook}
          onToggleSourcebook={toggleSourcebook}
          onInlineUpload={handleInlineUpload}
          onNext={handleNextFromStep1}
          onCancel={onCancel}
        />
      )}

      {step === 2 && (
        <NewCampaignStep2
          seriousness={seriousness}
          onSeriousnessChange={setSeriousness}
          grittiness={grittiness}
          onGrittinessChange={setGrittiness}
          tone={tone}
          onToneChange={setTone}
          effectiveAgents={effectiveAgents}
          effectiveDefaults={effectiveDefaults}
          synthesisAgents={synthesisAgents}
          onSynthesisAgentChange={(role, agentId) =>
            setSynthesisAgents((prev) => ({ ...prev, [role]: agentId }))
          }
          submitting={submitting}
          onBack={() => setStep(1)}
          onSubmit={handleCreateAtStep2}
        />
      )}

      {step === 3 && createdCampaign && (
        <NewCampaignStep3
          createdCampaign={createdCampaign}
          playerCount={playerCount}
          sourcebooks={sourcebooks}
          campaignSourcebookIds={campaignSourcebookIds}
          hasAttachedSourcebook={hasAttachedSourcebook}
          uploadingBook={uploadingBook}
          onAttachInStep3={handleAttachInStep3}
          onInlineUpload={handleInlineUpload}
          onCompleteWizard={onCompleteWizard}
        />
      )}
    </section>
  );
}
