import { useTerms } from "./terminology";
import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Upload, AlertCircle, Loader2, FileX } from "lucide-react";
import {
  RulebookSearchResult,
  RulebookSummary,
  deleteRulebook,
  listRulebooks,
  searchRulebooks,
  uploadRulebook,
} from "./api";

interface RulebookPanelProps {
  profileId: string;
  profileName: string;
}

type UploadStatus = "queued" | "uploading" | "done" | "error";

interface FileUpload {
  id: string;
  file: File;
  status: UploadStatus;
  error?: string;
}

const SUPPORTED_EXTENSIONS = [".pdf", ".md", ".markdown", ".txt"];

function isSupported(filename: string): boolean {
  const ext = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  return SUPPORTED_EXTENSIONS.includes(ext);
}

export function RulebookPanel({ profileId, profileName }: RulebookPanelProps) {
  const { rulebooks: rulebooksLabel } = useTerms();
  const [rulebooks, setRulebooks] = useState<RulebookSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<RulebookSearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [dropWarning, setDropWarning] = useState<string | null>(null);
  const [uploads, setUploads] = useState<FileUpload[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);

  // profileId changes remount this panel (keyed in ProfileSection); a
  // rulebooksLabel change must refetch without wiping the in-progress search.
  useEffect(() => {
    let cancelled = false;

    void listRulebooks(profileId)
      .then((items) => {
        if (!cancelled) {
          setRulebooks(items);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : `Failed to load ${rulebooksLabel}`
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, rulebooksLabel]);

  async function queueSelectedFiles(files: File[]) {
    setDropWarning(null);
    if (files.length === 0) return;

    const valid = files.filter((f) => isSupported(f.name));
    const unsupported = files.filter((f) => !isSupported(f.name));

    if (unsupported.length > 0) {
      const names = unsupported.map((f) => f.name).join(", ");
      setDropWarning(
        `Skipped unsupported file type(s): ${names}. Supported: .pdf, .md, .markdown, .txt`
      );
    }
    if (valid.length > 0) {
      await uploadFiles(valid);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    await queueSelectedFiles(files);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    await queueSelectedFiles(Array.from(event.dataTransfer.files ?? []));
  }

  async function uploadFiles(files: File[]): Promise<void> {
    const next: FileUpload[] = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      status: "queued",
    }));
    setUploads((prev) => [...prev, ...next]);
    setError(null);

    for (const upload of next) {
      upload.status = "uploading";
      setUploads((prev) =>
        prev.map((u) => (u.id === upload.id ? { ...u, status: "uploading" } : u))
      );
      try {
        const created = await uploadRulebook(profileId, upload.file);
        upload.status = "done";
        setUploads((prev) =>
          prev.map((u) => (u.id === upload.id ? { ...u, status: "done" } : u))
        );
        setRulebooks((prev) => [created, ...prev]);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : `Failed to upload ${rulebooksLabel}`;
        upload.status = "error";
        upload.error = message;
        setUploads((prev) =>
          prev.map((u) => (u.id === upload.id ? { ...u, status: "error", error: message } : u))
        );
        setError(message);
      }
    }
  }

  async function handleDelete(rulebookId: string) {
    setError(null);
    try {
      await deleteRulebook(profileId, rulebookId);
      setRulebooks((prev) => prev.filter((r) => r.id !== rulebookId));
      setResults((prev) =>
        prev ? prev.filter((r) => r.sourcebook_id !== rulebookId) : null
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to delete ${rulebooksLabel}`
      );
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setError(null);
    setSearching(true);
    try {
      const matches = await searchRulebooks(profileId, trimmed);
      setResults(matches);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to search ${rulebooksLabel}`
      );
    } finally {
      setSearching(false);
    }
  }

  const uploading = useMemo(
    () => uploads.some((u) => u.status === "uploading"),
    [uploads]
  );
  const doneCount = useMemo(
    () => uploads.filter((u) => u.status === "done").length,
    [uploads]
  );
  const errorCount = useMemo(
    () => uploads.filter((u) => u.status === "error").length,
    [uploads]
  );
  const uploadingCount = useMemo(
    () => uploads.filter((u) => u.status === "uploading").length,
    [uploads]
  );

  return (
    <section
      className="mt-6 border p-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">
            {rulebooksLabel} — {profileName}
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            Attach PDF, Markdown, or text files to {rulebooksLabel} for local hybrid search
            (FTS5 + vector). Drag files in, or use the picker.
          </p>
        </div>

        <label
          className="cursor-pointer px-3 py-1.5 text-xs font-medium"
          style={{
            backgroundColor: dragActive
              ? "var(--accent-hover)"
              : "var(--accent-primary)",
            color: "var(--bg-canvas)",
            borderRadius: "var(--radius-sm)",
            opacity: uploading ? 0.6 : 1,
          }}
        >
          {dragActive ? "Drop files here" : `+ Attach ${rulebooksLabel}`}
          <Upload size={14} className="ml-1" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.md,.markdown,.txt"
            multiple
            disabled={uploading}
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </label>
      </div>

      {/* Dropzone overlay feedback */}
      {dragActive && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2"
          style={{
            position: "absolute",
            inset: 0,
            border: "2px dashed var(--accent-primary)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "rgba(201, 138, 58, 0.10)",
            pointerEvents: "none",
            zIndex: 10,
          }}
        >
          <Upload size={28} strokeWidth={1.5} style={{ color: "var(--accent-primary)" }} />
          <span className="text-xs font-medium" style={{ color: "var(--accent-primary)" }}>
            Drop files to attach {rulebooksLabel}
          </span>
        </div>
      )}

      {/* Drop warning for unsupported types */}
      {dropWarning && (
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
          <AlertCircle size={14} className="mr-1.5" strokeWidth={1.5} />
          {dropWarning}
        </div>
      )}

      {/* Upload status strip */}
      {uploads.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {uploads.map((upload) => {
            const done = upload.status === "done";
            const failed = upload.status === "error";
            const pending = upload.status === "queued" || upload.status === "uploading";
            return (
              <div
                key={upload.id}
                className="flex items-center justify-between border px-3 py-2 text-xs"
                style={{
                  backgroundColor: done
                    ? "var(--bg-elevated)"
                    : failed
                    ? "var(--danger-subtle)"
                    : "var(--bg-surface)",
                  borderColor: failed
                    ? "var(--danger)"
                    : "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                  opacity: pending ? 0.8 : 1,
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {pending ? (
                    <Loader2 size={12} strokeWidth={1.5} />
                  ) : done ? (
                    <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                      indexed
                    </span>
                  ) : (
                    <FileX size={12} strokeWidth={1.5} style={{ color: "var(--danger)" }} />
                  )}
                  <span className="truncate" title={upload.file.name}>
                    {upload.file.name}
                  </span>
                  {upload.file.size > 0 && (
                    <span
                      className="ml-1.5 font-mono text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {((upload.file.size / 1024).toFixed(1))} KB
                    </span>
                  )}
                </div>
                {failed && (
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--danger)" }}
                    title={upload.error}
                  >
                    failed
                  </span>
                )}
              </div>
            );
          })}
          {uploads.length > 1 && (
            <div
              className="flex items-center justify-between border-t px-3 py-2 text-xs"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span style={{ color: "var(--text-muted)" }}>Uploads</span>
              <span style={{ color: "var(--text-primary)" }}>
                {doneCount} done{errorCount ? ` · ${errorCount} failed` : ""}{uploadingCount ? ` · ${uploadingCount} uploading` : ""}
              </span>
            </div>
          )}
        </div>
      )}

      {error && !uploads.some((u) => u.status === "error") && (
        <div
          className="mt-3 border px-3 py-2 text-xs"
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

      {/* Attached list */}
      <div className="mt-4">
        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Loading {rulebooksLabel}...
          </p>
        ) : rulebooks.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            No {rulebooksLabel} attached to {profileName} yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {rulebooks.map((rb) => (
              <li
                key={rb.id}
                className="flex items-center justify-between border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <div className="min-w-0 truncate">
                  <span className="font-medium">{rb.filename}</span>
                  <span
                    className="ml-2 font-mono"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {rb.chunk_count} {rb.chunk_count === 1 ? "chunk" : "chunks"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(rb.id)}
                  className="ml-3 text-xs hover:underline"
                  style={{ color: "var(--danger)" }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Hybrid Search */}
      <form onSubmit={(e) => void handleSearch(e)} className="mt-4 flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search attached ${rulebooksLabel} (e.g. grapple, spell components, initiative)...`}
          className="flex-1 border px-3 py-1.5 text-sm outline-none"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
          }}
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="border px-4 py-1.5 text-xs font-medium"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
            opacity: searching || !query.trim() ? 0.5 : 1,
          }}
        >
          {searching ? "Searching..." : "Search"}
        </button>
      </form>

      {/* Search Results */}
      {results !== null && (
        <div className="mt-4 space-y-2">
          {results.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              No matching passages found.
            </p>
          ) : (
            results.map((hit) => (
              <article
                key={`${hit.sourcebook_id}-${hit.chunk_index}`}
                className="border p-3"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span
                    className="font-mono font-medium"
                    style={{ color: "var(--accent-hover)" }}
                  >
                    {hit.filename}
                    {hit.page !== null ? ` · p. ${hit.page}` : ""}
                  </span>
                  <span
                    className="font-mono"
                    style={{ color: "var(--text-muted)" }}
                  >
                    score {hit.score.toFixed(4)}
                  </span>
                </div>
                <p
                  className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {hit.content}
                </p>
              </article>
            ))
          )}
        </div>
      )}
    </section>
  );
}
