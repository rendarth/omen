import type { SourcebookSummary, SystemProfile } from "../api";
import {
  INPUT_STYLE,
  PRIMARY_BTN_STYLE,
  SECONDARY_BTN_STYLE,
} from "../entities/ui";

export interface NewCampaignStep1Props {
  name: string;
  onNameChange: (value: string) => void;
  systemProfileId: string;
  onSystemProfileIdChange: (value: string) => void;
  customProfileId: string;
  onCustomProfileIdChange: (value: string) => void;
  systemProfiles: SystemProfile[];
  playerCount: string;
  onPlayerCountChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  sourcebooks: SourcebookSummary[];
  selectedSourcebookIds: string[];
  uploadingBook: boolean;
  onToggleSourcebook: (id: string) => void;
  onInlineUpload: (file: File | null) => Promise<void>;
  onNext: () => void;
  onCancel: () => void;
}

export function NewCampaignStep1({
  name,
  onNameChange,
  systemProfileId,
  onSystemProfileIdChange,
  customProfileId,
  onCustomProfileIdChange,
  systemProfiles,
  playerCount,
  onPlayerCountChange,
  description,
  onDescriptionChange,
  sourcebooks,
  selectedSourcebookIds,
  uploadingBook,
  onToggleSourcebook,
  onInlineUpload,
  onNext,
  onCancel,
}: NewCampaignStep1Props) {
  return (
    <div className="mt-6 space-y-4">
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
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="e.g. Ashen Vale"
          className="w-full border px-3 py-2 text-sm outline-none"
          style={INPUT_STYLE}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="campaign-profile"
            className="mb-1 block text-xs font-medium uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            System Profile
          </label>
          <select
            id="campaign-profile"
            value={systemProfileId}
            onChange={(e) => onSystemProfileIdChange(e.target.value)}
            className="w-full border px-3 py-2 text-sm outline-none"
            style={INPUT_STYLE}
          >
            {systemProfiles.length > 0 ? (
              systemProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))
            ) : (
              <option value={systemProfileId}>{systemProfileId}</option>
            )}
            <option value="__custom__">Custom System Profile...</option>
          </select>
          {systemProfileId === "__custom__" && (
            <input
              type="text"
              aria-label="Custom System Profile ID"
              value={customProfileId}
              onChange={(e) => onCustomProfileIdChange(e.target.value)}
              placeholder="e.g. generic or custom_profile_id"
              className="mt-2 w-full border px-3 py-2 text-sm outline-none"
              style={INPUT_STYLE}
            />
          )}
        </div>

        <div>
          <label
            htmlFor="campaign-player-count"
            className="mb-1 block text-xs font-medium uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Player Count (sizing hint)
          </label>
          <input
            id="campaign-player-count"
            type="number"
            min={1}
            max={20}
            value={playerCount}
            onChange={(e) => onPlayerCountChange(e.target.value)}
            className="w-full border px-3 py-2 text-sm outline-none"
            style={INPUT_STYLE}
          />
        </div>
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
          onChange={(e) => onDescriptionChange(e.target.value)}
          placeholder="Premise, setting, or starting region..."
          className="w-full border px-3 py-2 text-sm outline-none"
          style={INPUT_STYLE}
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="text-xs font-medium uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Starting Sourcebook (optional)
          </span>
          <label
            className="cursor-pointer border px-2.5 py-1 text-xs"
            style={SECONDARY_BTN_STYLE}
          >
            {uploadingBook ? "Uploading..." : "Upload Sourcebook"}
            <input
              type="file"
              accept=".pdf,.md,.txt"
              className="hidden"
              disabled={uploadingBook}
              onChange={(e) => void onInlineUpload(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        {sourcebooks.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {sourcebooks.map((book) => {
              const selected = selectedSourcebookIds.includes(book.id);
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => onToggleSourcebook(book.id)}
                  className="border px-2.5 py-1 text-xs"
                  style={selected ? PRIMARY_BTN_STYLE : SECONDARY_BTN_STYLE}
                >
                  {selected ? "✓ " : ""}
                  {book.filename}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            No sourcebooks in library yet — upload one above or skip for now.
          </p>
        )}
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          onClick={onNext}
          className="px-4 py-2 text-sm font-medium"
          style={PRIMARY_BTN_STYLE}
        >
          Next: Tone &amp; Vibe
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="border px-4 py-2 text-sm"
          style={SECONDARY_BTN_STYLE}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
