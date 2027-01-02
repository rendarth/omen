import { BookOpen } from "lucide-react";
import type { BestiaryEntryDetail, BestiaryEntryWrite } from "../api";
import { useTerms } from "../terminology";

export interface BestiaryFormState {
  editingSlug: string | null;
  name: string;
  role: string;
  threat_value: string;
  max_hp: string;
  hp_dice: string;
  defense: string;
  attacksText: string;
  tagsText: string;
  notes: string;
}

export const EMPTY_BESTIARY_FORM: BestiaryFormState = {
  editingSlug: null,
  name: "",
  role: "",
  threat_value: "1",
  max_hp: "10",
  hp_dice: "",
  defense: "",
  attacksText: "",
  tagsText: "",
  notes: "",
};

export function entryToBestiaryForm(entry: BestiaryEntryDetail): BestiaryFormState {
  return {
    editingSlug: entry.slug,
    name: entry.name,
    role: entry.role,
    threat_value: String(entry.threat_value),
    max_hp: String(entry.max_hp),
    hp_dice: entry.hp_dice ?? "",
    defense: entry.defense != null ? String(entry.defense) : "",
    attacksText: entry.attacks.join("\n"),
    tagsText: entry.tags.join(", "),
    notes: entry.notes,
  };
}

export function draftToBestiaryForm(draft: BestiaryEntryWrite): BestiaryFormState {
  return {
    editingSlug: null,
    name: draft.name,
    role: draft.role ?? "",
    threat_value: String(draft.threat_value ?? 1),
    max_hp: String(draft.max_hp),
    hp_dice: draft.hp_dice ?? "",
    defense: draft.defense != null ? String(draft.defense) : "",
    attacksText: (draft.attacks ?? []).join("\n"),
    tagsText: (draft.tags ?? []).join(", "),
    notes: draft.notes ?? "",
  };
}

interface BestiaryFormProps {
  form: BestiaryFormState;
  citations: string[];
  saving: boolean;
  onChange: (next: BestiaryFormState) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export function BestiaryForm({
  form,
  citations,
  saving,
  onChange,
  onSubmit,
  onCancel,
}: BestiaryFormProps) {
  const terms = useTerms();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {form.editingSlug ? `Edit / Override: ${form.name}` : `New ${terms.bestiary} Entry`}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer text-xs underline"
          style={{ color: "var(--text-secondary)" }}
        >
          Cancel
        </button>
      </div>

      {citations.length > 0 && (
        <div
          className="flex items-center gap-2 border px-3 py-2 text-xs"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>
            {terms.rulebooks} sources: {citations.join(", ")}
          </span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="mb-1 block font-medium">Name</span>
          <input
            required
            value={form.name}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
            className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block font-medium">Role</span>
          <input
            value={form.role}
            onChange={(e) => onChange({ ...form, role: e.target.value })}
            className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block font-medium">Max HP</span>
          <input
            type="number"
            min={1}
            required
            value={form.max_hp}
            onChange={(e) => onChange({ ...form, max_hp: e.target.value })}
            className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block font-medium">HP Dice</span>
          <input
            value={form.hp_dice}
            onChange={(e) => onChange({ ...form, hp_dice: e.target.value })}
            placeholder="e.g. 2d8+4"
            className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block font-medium">Defense / AC</span>
          <input
            value={form.defense}
            onChange={(e) => onChange({ ...form, defense: e.target.value })}
            className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block font-medium">Threat Value</span>
          <input
            type="number"
            step="any"
            value={form.threat_value}
            onChange={(e) => onChange({ ...form, threat_value: e.target.value })}
            className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </label>
      </div>

      <label className="block text-xs">
        <span className="mb-1 block font-medium">Attacks (one per line)</span>
        <textarea
          rows={3}
          value={form.attacksText}
          onChange={(e) => onChange({ ...form, attacksText: e.target.value })}
          className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
          style={{ borderColor: "var(--border-subtle)" }}
        />
      </label>

      <label className="block text-xs">
        <span className="mb-1 block font-medium">Tags (comma-separated)</span>
        <input
          value={form.tagsText}
          onChange={(e) => onChange({ ...form, tagsText: e.target.value })}
          className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
          style={{ borderColor: "var(--border-subtle)" }}
        />
      </label>

      <label className="block text-xs">
        <span className="mb-1 block font-medium">Notes</span>
        <textarea
          rows={3}
          value={form.notes}
          onChange={(e) => onChange({ ...form, notes: e.target.value })}
          className="w-full border bg-transparent px-2.5 py-1.5 text-sm"
          style={{ borderColor: "var(--border-subtle)" }}
        />
      </label>

      <button
        type="submit"
        disabled={saving}
        className="cursor-pointer px-4 py-2 text-sm font-medium disabled:opacity-50"
        style={{
          backgroundColor: "var(--accent-primary)",
          color: "var(--bg-canvas)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        {saving ? "Saving..." : "Save Entry"}
      </button>
    </form>
  );
}
