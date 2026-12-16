import { FormEvent, useState } from "react";
import { useTerms } from "../terminology";

interface NewCampaignFormProps {
  onCreate: (name: string, description: string) => Promise<boolean>;
  onCancel: () => void;
  onError: (message: string) => void;
}

export function NewCampaignForm({
  onCreate,
  onCancel,
  onError,
}: NewCampaignFormProps) {
  const { campaign: campaignLabel } = useTerms();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      onError(`${campaignLabel} name is required.`);
      return;
    }
    setSubmitting(true);
    try {
      await onCreate(name.trim(), description.trim());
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
    <h1
      className="text-2xl font-medium"
      style={{ fontFamily: "var(--font-display)" }}
    >
      New {campaignLabel}
    </h1>
    <p
      className="mt-1 text-sm"
      style={{ color: "var(--text-secondary)" }}
    >
      Creates a local Markdown workspace directory on disk.
    </p>

    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      <div>
        <label
          htmlFor="campaign-name"
          className="mb-1 block text-xs font-medium uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Name
        </label>
        <input
          id="campaign-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Ashen Vale"
          className="w-full border px-3 py-2 text-sm outline-none"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
      </div>

      <div>
        <label
          htmlFor="campaign-description"
          className="mb-1 block text-xs font-medium uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Description
        </label>
        <textarea
          id="campaign-description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Premise, tone, or starting region..."
          className="w-full border px-3 py-2 text-sm outline-none"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="cursor-pointer px-4 py-2 text-sm font-medium disabled:opacity-60"
          style={{
            backgroundColor: "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {submitting ? "Creating..." : `Create ${campaignLabel}`}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer border px-4 py-2 text-sm"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  </section>
  );
}
