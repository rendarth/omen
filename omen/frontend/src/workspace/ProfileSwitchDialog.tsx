import { useEffect, useRef } from "react";
import { useTerms } from "../terminology";

interface ProfileSwitchDialogProps {
  campaignName: string;
  fromName: string;
  toName: string;
  switching: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ProfileSwitchDialog({
  campaignName,
  fromName,
  toName,
  switching: switchingProfile,
  error: switchProfileError,
  onConfirm,
  onCancel,
}: ProfileSwitchDialogProps) {
  const { campaign: campaignLabel } = useTerms();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    confirmButtonRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !switchingProfile) {
        onCancelRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !dialogRef.current.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [switchingProfile]);

  return (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center p-4"
    style={{ backgroundColor: "var(--bg-scrim)" }}
  >
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="switch-profile-dialog-title"
      className="w-full max-w-md border p-6"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-strong)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <h2
        id="switch-profile-dialog-title"
        className="text-xl font-medium"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Switch System Profile?
      </h2>
      <p
        className="mt-2 text-sm leading-relaxed"
        style={{ color: "var(--text-secondary)" }}
      >
        Switch <strong>{campaignName}</strong> from{" "}
        <strong>{fromName}</strong>{" "}
        to <strong>{toName}</strong>? This updates the{" "}
        {campaignLabel.toLowerCase()} theme, terminology, and ruleset
        identity.
      </p>
      {switchProfileError && (
        <div
          role="alert"
          className="mt-4 border px-3 py-2 text-xs"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            color: "var(--danger)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {switchProfileError}
        </div>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          disabled={switchingProfile}
          onClick={() => {
            onCancel();
          }}
          className="cursor-pointer border px-3.5 py-1.5 text-sm"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          Cancel
        </button>
        <button
          ref={confirmButtonRef}
          type="button"
          disabled={switchingProfile}
          onClick={onConfirm}
          className="cursor-pointer px-3.5 py-1.5 text-sm font-medium disabled:opacity-60"
          style={{
            backgroundColor: "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {switchingProfile ? "Switching..." : "Confirm Switch"}
        </button>
      </div>
    </div>
  </div>
  );
}
