import { useEffect, useState } from "react";
import {
  clonePC,
  createPC,
  importPC,
  listCampaigns,
  listPCs,
  promoteAdHocCharacter,
  rollAdHocCharacter,
  type AdHocCharacterResponse,
  type CampaignSummary,
  type PCSummary,
} from "../api";
import { useTerms } from "../terminology";
import { PRIMARY_BTN_STYLE } from "./ui";

function formatProfileMismatchWarning(
  verb: "Imported" | "Cloned",
  name: string,
  sourceProfile: string | null,
  targetProfile: string | null
): string {
  return `${verb} ${name} from System Profile "${sourceProfile}" into "${targetProfile}". Stats and notes were preserved for manual adjustment.`;
}

interface SessionZeroPcSectionProps {
  campaignSlug: string;
}

export function SessionZeroPcSection({ campaignSlug }: SessionZeroPcSectionProps) {
  const terms = useTerms();

  const [pcs, setPcs] = useState<PCSummary[]>([]);
  const [pcName, setPcName] = useState("");
  const [pcLevel, setPcLevel] = useState("1");
  const [pcHpMax, setPcHpMax] = useState("10");
  const [creatingPc, setCreatingPc] = useState(false);
  const [rollingPc, setRollingPc] = useState(false);
  const [savingRolledPc, setSavingRolledPc] = useState(false);
  const [rolledPc, setRolledPc] = useState<AdHocCharacterResponse | null>(null);
  const [pcError, setPcError] = useState<string | null>(null);
  const [pcWarning, setPcWarning] = useState<string | null>(null);
  const [importingPc, setImportingPc] = useState(false);

  const [showClonePanel, setShowClonePanel] = useState(false);
  const [otherCampaigns, setOtherCampaigns] = useState<CampaignSummary[]>([]);
  const [cloneCampaignSlug, setCloneCampaignSlug] = useState("");
  const [cloneCampaignPcs, setCloneCampaignPcs] = useState<PCSummary[]>([]);
  const [clonePcSlug, setClonePcSlug] = useState("");
  const [cloningPc, setCloningPc] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listPCs(campaignSlug)
      .then((list) => {
        if (!cancelled) setPcs(list);
      })
      .catch(() => {
        // Ignore initial load errors
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug]);

  async function handleCreatePc(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = pcName.trim();
    if (!trimmed) return;
    setCreatingPc(true);
    setPcError(null);
    const parsedLevel = Number.parseInt(pcLevel, 10);
    const parsedHp = Number.parseInt(pcHpMax, 10);
    try {
      const created = await createPC(campaignSlug, {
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
      const rolled = await rollAdHocCharacter(campaignSlug, {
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
      const promoted = await promoteAdHocCharacter(campaignSlug, {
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

  async function handleImportPcFile(file: File | null) {
    if (!file) return;
    setImportingPc(true);
    setPcError(null);
    setPcWarning(null);
    try {
      const content = await file.text();
      const result = await importPC(campaignSlug, {
        filename: file.name,
        content,
      });
      const importedPc = result.pc;
      setPcs((prev) => [...prev, importedPc]);
      if (result.profile_mismatch) {
        setPcWarning(
          formatProfileMismatchWarning(
            "Imported",
            importedPc.name,
            result.source_profile,
            result.target_profile
          )
        );
      }
    } catch (err) {
      setPcError(err instanceof Error ? err.message : `Failed to import ${terms.pc}.`);
    } finally {
      setImportingPc(false);
    }
  }

  async function handleToggleClonePanel() {
    const next = !showClonePanel;
    setShowClonePanel(next);
    if (!next) return;
    try {
      const all = await listCampaigns();
      const others = all.filter((c) => c.slug !== campaignSlug);
      setOtherCampaigns(others);
      if (others.length > 0 && !cloneCampaignSlug) {
        const firstSlug = others[0].slug;
        setCloneCampaignSlug(firstSlug);
        const otherPcs = await listPCs(firstSlug);
        setCloneCampaignPcs(otherPcs);
        setClonePcSlug(otherPcs[0]?.slug ?? "");
      }
    } catch (err) {
      setPcError(
        err instanceof Error
          ? err.message
          : `Failed to load other ${terms.campaign}s.`
      );
    }
  }

  async function handleSelectCloneCampaign(slug: string) {
    setCloneCampaignSlug(slug);
    setClonePcSlug("");
    if (!slug) {
      setCloneCampaignPcs([]);
      return;
    }
    try {
      const otherPcs = await listPCs(slug);
      setCloneCampaignPcs(otherPcs);
      setClonePcSlug(otherPcs[0]?.slug ?? "");
    } catch (err) {
      setPcError(
        err instanceof Error ? err.message : `Failed to load ${terms.pcs}.`
      );
    }
  }

  async function handleClonePc() {
    if (!cloneCampaignSlug || !clonePcSlug) return;
    setCloningPc(true);
    setPcError(null);
    setPcWarning(null);
    try {
      const result = await clonePC(campaignSlug, {
        source_campaign_slug: cloneCampaignSlug,
        source_pc_slug: clonePcSlug,
      });
      const clonedPc = result.pc;
      setPcs((prev) => [...prev, clonedPc]);
      if (result.profile_mismatch) {
        setPcWarning(
          formatProfileMismatchWarning(
            "Cloned",
            clonedPc.name,
            result.source_profile,
            result.target_profile
          )
        );
      }
      setShowClonePanel(false);
    } catch (err) {
      setPcError(err instanceof Error ? err.message : `Failed to clone ${terms.pc}.`);
    } finally {
      setCloningPc(false);
    }
  }

  return (
    <div
      className="space-y-3 border-t pt-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Starting Party ({terms.pcs})</h4>
        <div className="flex flex-wrap items-center gap-2">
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
          <label
            className="cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {importingPc ? "Importing..." : `Import ${terms.pc} Sheet`}
            <input
              type="file"
              accept=".md,.markdown,.json"
              className="hidden"
              disabled={importingPc}
              onChange={(e) =>
                void handleImportPcFile(e.target.files?.[0] ?? null)
              }
            />
          </label>
          <button
            type="button"
            onClick={() => void handleToggleClonePanel()}
            className="rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            Clone from {terms.campaign}
          </button>
        </div>
      </div>

      {showClonePanel && (
        <div
          className="flex flex-wrap items-end gap-2 rounded-[var(--radius-sm)] border p-3 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {otherCampaigns.length === 0 ? (
            <p style={{ color: "var(--text-secondary)" }}>
              No other {terms.campaign}s available to clone from.
            </p>
          ) : (
            <>
              <label className="min-w-[160px] flex-1 space-y-1">
                <span style={{ color: "var(--text-secondary)" }}>
                  Source {terms.campaign}
                </span>
                <select
                  aria-label={`Source ${terms.campaign}`}
                  value={cloneCampaignSlug}
                  onChange={(e) => void handleSelectCloneCampaign(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-xs"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {otherCampaigns.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-[160px] flex-1 space-y-1">
                <span style={{ color: "var(--text-secondary)" }}>
                  Source {terms.pc}
                </span>
                <select
                  aria-label={`Source ${terms.pc}`}
                  value={clonePcSlug}
                  onChange={(e) => setClonePcSlug(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-xs"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {cloneCampaignPcs.length === 0 ? (
                    <option value="">No {terms.pcs} found</option>
                  ) : (
                    cloneCampaignPcs.map((pc) => (
                      <option key={pc.slug} value={pc.slug}>
                        {pc.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <button
                type="button"
                disabled={cloningPc || !clonePcSlug}
                onClick={() => void handleClonePc()}
                className="rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium"
                style={PRIMARY_BTN_STYLE}
              >
                {cloningPc ? "Cloning..." : `Clone ${terms.pc}`}
              </button>
            </>
          )}
        </div>
      )}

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
          style={PRIMARY_BTN_STYLE}
        >
          {creatingPc ? "Adding..." : `Add ${terms.pc}`}
        </button>
      </form>

      {pcError && (
        <p role="alert" className="text-xs text-red-400">
          {pcError}
        </p>
      )}
      {pcWarning && (
        <p role="status" className="text-xs text-amber-400">
          {pcWarning}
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
              style={PRIMARY_BTN_STYLE}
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
  );
}
