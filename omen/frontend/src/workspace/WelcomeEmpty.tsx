import { Plus } from "lucide-react";
import { useTerms } from "../terminology";

export function WelcomeEmpty({ onCreate }: { onCreate: () => void }) {
  const { campaign: campaignLabel } = useTerms();
  return (
  <div className="py-20 text-center">
    <h1
      className="text-3xl font-medium"
      style={{ fontFamily: "var(--font-display)" }}
    >
      Welcome to Omen
    </h1>
    <p
      className="mx-auto mt-2 max-w-md text-sm"
      style={{ color: "var(--text-secondary)" }}
    >
      Create a {campaignLabel} to initialize its local Markdown notebook on
      disk.
    </p>
    <button
      type="button"
      onClick={onCreate}
      className="mt-6 inline-flex cursor-pointer items-center gap-1.5 px-4 py-2 text-sm font-medium"
      style={{
        backgroundColor: "var(--accent-primary)",
        color: "var(--bg-canvas)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      Create Your First {campaignLabel}
    </button>
  </div>
  );
}
