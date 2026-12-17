import { Save } from "lucide-react";
import { PRIMARY_BTN_STYLE } from "./entities/ui";

interface SettingsActionButtonsProps {
  saveLabel: string;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
}

export function SettingsActionButtons({
  saveLabel,
  saving,
  onSave,
  onReset,
}: SettingsActionButtonsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
        style={PRIMARY_BTN_STYLE}
      >
        <Save className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        {saveLabel}
      </button>
      <button
        type="button"
        onClick={onReset}
        disabled={saving}
        className="border px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        Reset to fallback
      </button>
    </div>
  );
}
