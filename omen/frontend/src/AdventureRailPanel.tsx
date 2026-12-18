import { useCallback, useEffect, useState } from "react";
import { Minus, Plus, Sparkles } from "lucide-react";
import {
  createAdventureRail,
  extractAdventureRail,
  getAdventureRail,
  updateAdventureRail,
} from "./api";
import type { AdventureBeat, AdventureRailDetail, AdventureRailWrite } from "./api/types";

interface AdventureRailPanelProps {
  campaignSlug: string;
  attachedRulebookIds?: string[];
}

const RAIL_STATES: { value: "on-rail" | "tangent" | "re-converging"; label: string }[] = [
  { value: "on-rail", label: "On Rail" },
  { value: "tangent", label: "Tangent" },
  { value: "re-converging", label: "Re-converging" },
];

function emptyBeat(): AdventureBeat {
  return { title: "", status: "pending", section_reference: "" };
}

export function AdventureRailPanel({
  campaignSlug,
  attachedRulebookIds = [],
}: AdventureRailPanelProps) {
  const [rail, setRail] = useState<AdventureRailDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [form, setForm] = useState<AdventureRailWrite>({
    title: "",
    rail_state: "on-rail",
    beats: [],
    section_references: [],
  });

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const detail = await getAdventureRail(campaignSlug);
      setRail(detail);
      setForm({
        title: detail.title,
        rail_state: detail.rail_state as AdventureRailWrite["rail_state"],
        beats: detail.beats.map((b) => ({
          title: b.title,
          status: b.status,
          section_reference: b.section_reference ?? "",
        })),
        section_references: [...detail.section_references],
      });
    } catch (err) {
      const status =
        err instanceof Error && "status" in err ? (err as { status: number }).status : null;
      if (status === 404) {
        setRail(null);
        setForm({
          title: "",
          rail_state: "on-rail",
          beats: [],
          section_references: [],
        });
      } else {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to load the Adventure Rail for ${campaignSlug}`
        );
      }
    } finally {
      setLoading(false);
    }
  }, [campaignSlug]);

  // One-shot load on mount. setState happens inside `load`'s async body (not
  // synchronously in the effect body), mirroring RulebookPanel, so it does not
  // trip react-hooks/set-state-in-effect.
  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function setField<K extends keyof AdventureRailWrite>(key: K, value: AdventureRailWrite[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function addBeat() {
    setForm((prev) => ({ ...prev, beats: [...prev.beats, emptyBeat()] }));
  }

  function removeBeat(index: number) {
    setForm((prev) => {
      const beats = [...prev.beats];
      beats.splice(index, 1);
      return { ...prev, beats };
    });
  }

  function setBeatField(index: number, key: keyof AdventureBeat, value: string) {
    setForm((prev) => {
      const beats = [...prev.beats];
      beats[index] = { ...beats[index], [key]: value };
      return { ...prev, beats };
    });
  }

  function addSectionReference() {
    setForm((prev) => ({ ...prev, section_references: [...prev.section_references, ""] }));
  }

  function removeSectionReference(index: number) {
    setForm((prev) => {
      const refs = [...prev.section_references];
      refs.splice(index, 1);
      return { ...prev, section_references: refs };
    });
  }

  function setSectionReference(index: number, value: string) {
    setForm((prev) => {
      const refs = [...prev.section_references];
      refs[index] = value;
      return { ...prev, section_references: refs };
    });
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const cleaned: AdventureRailWrite = {
        title: form.title.trim(),
        rail_state: form.rail_state,
        beats: form.beats
          .map((b) => ({ ...b, title: b.title.trim(), status: b.status.trim() || "pending" }))
          .filter((b) => b.title.length > 0),
        section_references: form.section_references
          .map((r) => r.trim())
          .filter((r) => r.length > 0),
      };
      if (!cleaned.title) {
        setError("Title cannot be blank.");
        return;
      }
      const saved =
        rail === null
          ? await createAdventureRail(campaignSlug, cleaned)
          : await updateAdventureRail(campaignSlug, cleaned);
      setRail(saved);
      setForm({
        title: saved.title,
        rail_state: saved.rail_state as AdventureRailWrite["rail_state"],
        beats: saved.beats.map((b) => ({
          title: b.title,
          status: b.status,
          section_reference: b.section_reference ?? "",
        })),
        section_references: [...saved.section_references],
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save the Adventure Rail."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleExtract() {
    setError(null);
    setExtracting(true);
    try {
      const draft = await extractAdventureRail(campaignSlug, {
        rulebook_ids: attachedRulebookIds,
        instructions: "Extract the Adventure Rail milestones.",
      });
      setForm({
        title: draft.title,
        rail_state: draft.rail_state as AdventureRailWrite["rail_state"],
        beats: draft.beats.map((b) => ({
          title: b.title,
          status: b.status,
          section_reference: b.section_reference ?? "",
        })),
        section_references: [...draft.section_references],
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to extract the Adventure Rail."
      );
    } finally {
      setExtracting(false);
    }
  }

  const hasRail = rail !== null;

  return (
    <section
      className="mt-6 border p-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div>
          <h3 className="text-base font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            Adventure Rail
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            Editable milestone outline of key story beats extracted from an attached Adventure
            Sourcebook. Always {hasRail ? rail!.visibility : "dm-only"}.
          </p>
        </div>
        {hasRail && rail.visibility === "dm-only" && (
          <span
            className="inline-flex items-center gap-1 border px-2 py-0.5 text-xs font-medium"
            style={{
              borderColor: "var(--spoiler-dm-border)",
              backgroundColor: "var(--spoiler-dm-bg)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <span style={{ color: "var(--spoiler-dm-border)" }}>DM Only</span>
          </span>
        )}
      </div>

      {error && (
        <div
          className="mt-3 border px-3 py-2 text-xs"
          role="alert"
          style={{
            borderColor: "var(--danger)",
            color: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="mt-4 space-y-3">
        <div>
          <label
            htmlFor="rail-title"
            className="block text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            Title
          </label>
          <input
            id="rail-title"
            value={form.title}
            onChange={(e) => setField("title", e.target.value)}
            disabled={loading || saving}
            className="w-full border px-3 py-1.5 text-xs outline-none"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          />
        </div>

        <div>
          <label
            htmlFor="rail-state"
            className="block text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            Rail State
          </label>
          <select
            id="rail-state"
            value={form.rail_state}
            onChange={(e) => setField("rail_state", e.target.value as AdventureRailWrite["rail_state"])}
            disabled={loading || saving}
            className="w-full border px-3 py-1.5 text-xs outline-none"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            {RAIL_STATES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Beats
            </span>
            <button
              type="button"
              onClick={addBeat}
              disabled={loading || saving}
              className="inline-flex items-center gap-1 border px-2 py-1 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              Add Beat
            </button>
          </div>
          {form.beats.length === 0 ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              No beats yet. Add a beat or extract from an attached Sourcebook.
            </p>
          ) : (
            <div className="space-y-1.5">
              {form.beats.map((beat, index) => (
                <div
                  key={index}
                  className="border p-2.5"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={beat.title}
                      onChange={(e) => setBeatField(index, "title", e.target.value)}
                      placeholder="Beat title"
                      className="border px-2 py-1 text-xs w-48 outline-none"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    />
                    <select
                      value={beat.status || "pending"}
                      onChange={(e) => setBeatField(index, "status", e.target.value)}
                      className="border px-2 py-1 text-xs outline-none"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="skipped">Skipped</option>
                    </select>
                    <input
                      value={beat.section_reference ?? ""}
                      onChange={(e) => setBeatField(index, "section_reference", e.target.value)}
                      placeholder="Section reference"
                      className="border px-2 py-1 text-xs w-40 outline-none"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void removeBeat(index)}
                      className="inline-flex items-center gap-1 border px-2 py-1 text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-secondary)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Section References
            </span>
            <button
              type="button"
              onClick={addSectionReference}
              disabled={loading || saving}
              className="inline-flex items-center gap-1 border px-2 py-1 text-xs font-medium disabled:opacity-50"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              Add Reference
            </button>
          </div>
          {form.section_references.length === 0 ? (
            <p className="px-2 py-3 text-xs" style={{ color: "var(--text-muted)" }}>
              No section references yet.
            </p>
          ) : (
            <div className="space-y-1">
              {form.section_references.map((ref, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    value={ref}
                    onChange={(e) => void setSectionReference(index, e.target.value)}
                    placeholder="e.g. prologue"
                    className="flex-1 border px-2 py-1 text-xs outline-none"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void removeSectionReference(index)}
                    className="inline-flex items-center gap-1 border px-2 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={loading || saving || !form.title.trim()}
            className="inline-flex items-center gap-1.5 border px-4 py-1.5 text-xs font-medium disabled:opacity-50"
            style={PRIMARY_BTN_STYLE}
          >
            {hasRail ? "Save Rail" : "Create Rail"}
          </button>
          <button
            type="button"
            onClick={handleExtract}
            disabled={loading || saving || extracting}
            className="inline-flex items-center gap-1.5 border px-4 py-1.5 text-xs font-medium disabled:opacity-50"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            {extracting ? "Extracting..." : "Extract from Sourcebooks"}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading || saving}
            className="inline-flex items-center gap-1 border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-secondary)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            Reload
          </button>
        </div>
      </form>

      {rail && (
        <div className="mt-4 border p-4" style={{ borderColor: "var(--border-subtle)", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-canvas)" }}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {campaignSlug}/rail.md
            </span>
            <button
              type="button"
              onClick={() => setShowSource((prev) => !prev)}
              className="inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {showSource ? "Hide Source" : "Show Source"}
            </button>
          </div>
          {showSource ? (
            <pre
              className="overflow-x-auto whitespace-pre-wrap border p-3 text-xs leading-relaxed font-mono"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {rail.markdown}
            </pre>
          ) : (
            <div className="text-xs whitespace-pre-wrap" style={{ color: "var(--text-secondary)" }}>
              {`Rail state: ${rail.rail_state}\n` +
                `Visibility: ${rail.visibility}\n` +
                `Created: ${rail.created_at}\n` +
                `Updated: ${rail.updated_at}\n` +
                `Beats: ${rail.beats.length}\n` +
                `Section references: ${rail.section_references.join(", ") || "(none)"}`}
            </div>
          )}
        </div>
      )}

      {!rail && !loading && !error && (
        <div className="mt-4 py-6 text-center">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            No Adventure Rail yet. Create one above, or extract it from an attached Adventure
            Sourcebook.
          </p>
        </div>
      )}
    </section>
  );
}

const PRIMARY_BTN_STYLE = {
  borderColor: "var(--border-strong)",
  backgroundColor: "var(--bg-elevated)",
  color: "var(--text-primary)",
  borderRadius: "var(--radius-sm)",
};
