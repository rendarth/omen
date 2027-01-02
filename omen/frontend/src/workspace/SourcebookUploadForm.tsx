import { FormEvent, useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import {
  attachSourcebookToProfile,
  uploadSourcebook,
} from "../api";
import { SOURCEBOOK_TAGS } from "../api/types";
import { useTerms } from "../terminology";

interface SourcebookUploadFormProps {
  campaignSlug?: string;
  campaignName?: string;
  profileId?: string;
  profileName?: string;
  onUploaded: () => void;
}

export function SourcebookUploadForm({
  campaignSlug,
  campaignName,
  profileId,
  profileName,
  onUploaded,
}: SourcebookUploadFormProps) {
  const terms = useTerms();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileId = useId();
  const profileAttachId = useId();
  const campaignAttachId = useId();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [attachToProfile, setAttachToProfile] = useState(false);
  const [attachToCampaign, setAttachToCampaign] = useState(Boolean(campaignSlug));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Select a PDF, Markdown, or text file to upload.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const targetCampaign = attachToCampaign ? campaignSlug : undefined;
      const created = targetCampaign
        ? await uploadSourcebook(selectedFile, tags, targetCampaign)
        : await uploadSourcebook(selectedFile, tags);

      if (attachToProfile && profileId) {
        await attachSourcebookToProfile(profileId, created.id);
      }

      onUploaded();

      if (created.parse_warning) {
        setError(created.parse_warning);
      } else if (
        created.bestiary_entries_synced &&
        created.bestiary_entries_synced > 0
      ) {
        setNotice(
          `Indexed ${created.filename} and populated ${created.bestiary_entries_synced} ${terms.bestiary} ${created.bestiary_entries_synced === 1 ? "entry" : "entries"}.`
        );
      } else {
        setNotice(`Uploaded ${created.filename}.`);
      }

      setSelectedFile(null);
      setTags([]);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload Sourcebook."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="space-y-1.5">
        <label
          htmlFor={fileId}
          className="block text-xs font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          Upload Sourcebook
        </label>
        <input
          ref={fileInputRef}
          id={fileId}
          type="file"
          accept=".pdf,.md,.markdown,.txt"
          disabled={submitting}
          onChange={(e) => {
            setSelectedFile(e.target.files?.[0] ?? null);
            setError(null);
          }}
          className="w-full border px-2.5 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          PDF, Markdown, or plain text. All Sourcebooks are {terms.dm}-only.
        </p>
      </div>

      <div className="space-y-1.5">
        <span
          className="block text-xs font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          Tags
        </span>
        <div className="flex flex-wrap gap-1.5">
          {SOURCEBOOK_TAGS.map((tag) => {
            const active = tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                disabled={submitting}
                onClick={() => toggleTag(tag)}
                className="cursor-pointer border px-2 py-0.5 text-xs transition-colors"
                style={{
                  borderRadius: "var(--radius-sm)",
                  borderColor: active
                    ? "var(--accent-primary)"
                    : "var(--border-subtle)",
                  backgroundColor: active
                    ? "var(--accent-subtle)"
                    : "transparent",
                  color: active
                    ? "var(--accent-primary)"
                    : "var(--text-secondary)",
                }}
              >
                {tag}
              </button>
            );
          })}
        </div>
      </div>

      {(profileId || campaignSlug) && (
        <div
          className="space-y-2 border p-3"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <span
            className="block text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            Attachments
          </span>

          {profileId && (
            <label
              htmlFor={profileAttachId}
              className="flex cursor-pointer items-center gap-2 text-xs"
              style={{ color: "var(--text-primary)" }}
            >
              <input
                id={profileAttachId}
                type="checkbox"
                checked={attachToProfile}
                disabled={submitting}
                onChange={(e) => setAttachToProfile(e.target.checked)}
              />
              <span>
                Attach to System Profile ({profileName ?? profileId})
              </span>
            </label>
          )}

          {campaignSlug && (
            <label
              htmlFor={campaignAttachId}
              className="flex cursor-pointer items-center gap-2 text-xs"
              style={{ color: "var(--text-primary)" }}
            >
              <input
                id={campaignAttachId}
                type="checkbox"
                checked={attachToCampaign}
                disabled={submitting}
                onChange={(e) => setAttachToCampaign(e.target.checked)}
              />
              <span>
                Attach to {terms.campaign} ({campaignName ?? campaignSlug})
              </span>
            </label>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border px-2.5 py-1.5 text-xs"
          style={{
            borderColor: "var(--danger)",
            backgroundColor: "var(--danger-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="border px-2.5 py-1.5 text-xs"
          style={{
            borderColor: "var(--success)",
            backgroundColor: "var(--success-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {notice}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !selectedFile}
        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 border py-2 text-xs font-medium disabled:opacity-50"
        style={{
          backgroundColor: "var(--accent-primary)",
          borderColor: "var(--accent-primary)",
          color: "var(--bg-canvas)",
          borderRadius: "var(--radius-sm)",
        }}
      >
        <Upload className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        <span>{submitting ? "Uploading..." : "Upload Sourcebook"}</span>
      </button>
    </form>
  );
}
