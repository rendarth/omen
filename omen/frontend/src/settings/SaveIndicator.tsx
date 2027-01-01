import { Check, Loader2 } from "lucide-react";

interface SaveIndicatorProps {
  saving?: boolean;
  savedLabel?: string | null;
}

export function SaveIndicator({ saving, savedLabel }: SaveIndicatorProps) {
  if (saving) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1 text-[11px]"
        style={{ color: "var(--text-muted)" }}
      >
        <Loader2
          className="h-3 w-3 animate-spin"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        Saving…
      </span>
    );
  }

  if (!savedLabel) return null;

  return (
    <span
      role="status"
      className="inline-flex items-center gap-1 text-[11px] font-medium"
      style={{ color: "var(--success)" }}
    >
      <Check className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
      {savedLabel}
    </span>
  );
}
