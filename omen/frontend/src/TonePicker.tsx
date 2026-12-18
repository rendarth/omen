import { useId } from "react";
import type { ToneConfig } from "./api";

export const TONE_PRESET_TAGS = [
  "funny",
  "serious",
  "outlandish",
  "gritty",
  "heroic",
  "mysterious",
] as const;

interface TonePickerProps {
  value: ToneConfig;
  onChange: (next: ToneConfig) => void;
  idPrefix?: string;
  disabled?: boolean;
}

export function TonePicker({
  value,
  onChange,
  idPrefix,
  disabled = false,
}: TonePickerProps) {
  const autoId = useId();
  const vibeId = idPrefix ? `${idPrefix}-vibe-note` : `${autoId}-vibe-note`;

  function toggleTag(tag: string) {
    const exists = value.tags.includes(tag);
    const nextTags = exists
      ? value.tags.filter((t) => t !== tag)
      : [...value.tags, tag];
    onChange({ ...value, tags: nextTags });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tone tags">
        {TONE_PRESET_TAGS.map((tag) => {
          const active = value.tags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => toggleTag(tag)}
              className="cursor-pointer border px-2.5 py-1 text-xs font-medium capitalize transition-colors disabled:opacity-60"
              style={{
                backgroundColor: active
                  ? "var(--accent-primary)"
                  : "var(--bg-elevated)",
                borderColor: active
                  ? "var(--accent-primary)"
                  : "var(--border-subtle)",
                color: active ? "var(--bg-canvas)" : "var(--text-secondary)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              {tag}
            </button>
          );
        })}
      </div>

      <div>
        <label
          htmlFor={vibeId}
          className="mb-1 block text-xs font-medium uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Vibe note
        </label>
        <input
          id={vibeId}
          type="text"
          disabled={disabled}
          value={value.vibe_note}
          onChange={(e) => onChange({ ...value, vibe_note: e.target.value })}
          placeholder="e.g. Terry Pratchett meets low-magic noir"
          className="w-full border px-3 py-1.5 text-sm outline-none disabled:opacity-60"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
      </div>
    </div>
  );
}
