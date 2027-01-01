import { Fragment, ReactNode } from "react";
import { Eye, Lock } from "lucide-react";

function renderInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(
        <Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="px-1 py-0.5 text-xs"
          style={{
            fontFamily: "var(--font-mono)",
            backgroundColor: "var(--bg-elevated)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);
  }
  return tokens;
}

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "");
}

const ORDERED_LIST_RE = /^\d+\.\s+(.*)$/;
const TABLE_SEPARATOR_RE = /^\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/;

function splitTableRow(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const header = lines[index].trim();
  const separator = lines[index + 1].trim();
  return header.includes("|") && TABLE_SEPARATOR_RE.test(separator);
}

function renderStandardBlocks(content: string, keyPrefix: string): ReactNode[] {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      blocks.push(
        <hr
          key={`${keyPrefix}-${key++}`}
          className="my-4 border-t"
          style={{ borderColor: "var(--border-subtle)" }}
        />
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h2
          key={`${keyPrefix}-${key++}`}
          className="mt-4 text-2xl font-medium tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {renderInline(trimmed.slice(2))}
        </h2>
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h4
          key={`${keyPrefix}-${key++}`}
          className="mt-4 text-sm font-semibold uppercase tracking-wide"
          style={{ color: "var(--text-secondary)" }}
        >
          {renderInline(trimmed.slice(4))}
        </h4>
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h3
          key={`${keyPrefix}-${key++}`}
          className="mt-5 text-lg font-medium"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {renderInline(trimmed.slice(3))}
        </h3>
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <blockquote
          key={`${keyPrefix}-${key++}`}
          className="border-l-2 pl-4 text-sm italic leading-relaxed"
          style={{
            borderColor: "var(--border-strong)",
            color: "var(--text-secondary)",
          }}
        >
          {renderInline(quoteLines.join(" "))}
        </blockquote>
      );
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))
      ) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul
          key={`${keyPrefix}-${key++}`}
          className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (ORDERED_LIST_RE.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const match = ORDERED_LIST_RE.exec(lines[i].trim());
        if (!match) break;
        items.push(match[1]);
        i++;
      }
      blocks.push(
        <ol
          key={`${keyPrefix}-${key++}`}
          className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i]);
      i += 2; // skip header and separator
      const rows: string[][] = [];
      // Check for pipe presence before splitting so splitTableRow runs once per row.
      const headerCellCount = headers.length;
      while (i < lines.length && lines[i].trim().includes("|")) {
        const cells = splitTableRow(lines[i]);
        if (cells.length !== headerCellCount) break;
        rows.push(cells);
        i++;
      }
      blocks.push(
        <div
          key={`${keyPrefix}-${key++}`}
          className="overflow-x-auto border"
          style={{
            borderColor: "var(--border-subtle)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr
                className="border-b"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                {headers.map((header, idx) => (
                  <th
                    key={idx}
                    className="px-3 py-2 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {renderInline(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  className="border-b last:border-b-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {headers.map((_, colIdx) => (
                    <td key={colIdx} className="px-3 py-2 align-top leading-relaxed">
                      {renderInline(row[colIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("#") &&
      !lines[i].trim().startsWith("> ") &&
      !lines[i].trim().startsWith("- ") &&
      !lines[i].trim().startsWith("* ") &&
      !ORDERED_LIST_RE.test(lines[i].trim()) &&
      !isTableStart(lines, i) &&
      lines[i].trim() !== "---" &&
      lines[i].trim() !== "***"
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    blocks.push(
      <p key={`${keyPrefix}-${key++}`} className="text-sm leading-7">
        {renderInline(paraLines.join(" "))}
      </p>
    );
  }

  return blocks;
}

const SPOILER_BLOCK_SOURCE =
  String.raw`(?:<!--\s*dm-only\s*-->([\s\S]*?)<!--\s*\/dm-only\s*-->|:::\s*dm-only\s*\n([\s\S]*?):::|<!--\s*npc:([a-zA-Z0-9_-]+)\s*-->([\s\S]*?)<!--\s*\/npc:\3\s*-->|:::\s*npc:([a-zA-Z0-9_-]+)\s*\n([\s\S]*?):::)`;

type SpoilerScope = { kind: "dm" } | { kind: "npc"; npcId: string };

function SpoilerCallout({
  scope,
  body,
  keyPrefix,
}: {
  scope: SpoilerScope;
  body: string;
  keyPrefix: string;
}) {
  const isDm = scope.kind === "dm";
  const ariaLabel = isDm
    ? "DM Only Spoiler Gate"
    : `Spoiler Gate, visible to ${scope.npcId}`;
  const badgeLabel = isDm ? "DM Only" : `npc:${scope.npcId}`;
  const bgVar = isDm ? "var(--spoiler-dm-bg)" : "var(--spoiler-npc-bg)";
  const borderVar = isDm
    ? "var(--spoiler-dm-border)"
    : "var(--spoiler-npc-border)";
  const Icon = isDm ? Lock : Eye;

  return (
    <aside
      aria-label={ariaLabel}
      className="my-4 border-l-2 px-4 py-3"
      style={{
        backgroundColor: bgVar,
        borderColor: borderVar,
        borderRadius: "var(--radius-sm)",
      }}
    >
      <div className="mb-2 flex items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider"
          style={{
            border: `1px solid ${borderVar}`,
            color: "var(--text-primary)",
            borderRadius: "var(--radius-sm)",
            fontFamily: "var(--font-mono)",
          }}
        >
          <Icon className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
          {badgeLabel}
        </span>
      </div>
      <div className="space-y-2">
        {renderStandardBlocks(body.trim(), keyPrefix)}
      </div>
    </aside>
  );
}

export function MarkdownProse({
  content,
  stripLeadingHeading = false,
}: {
  content: string;
  stripLeadingHeading?: boolean;
}) {
  const withoutFrontmatter = stripFrontmatter(content);
  const cleaned = stripLeadingHeading
    ? withoutFrontmatter.replace(/^\s*#\s+[^\n]*(?:\n+|$)/, "")
    : withoutFrontmatter;
  const segments: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockIndex = 0;

  const spoilerBlockRe = new RegExp(SPOILER_BLOCK_SOURCE, "gi");
  while ((match = spoilerBlockRe.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const before = cleaned.slice(lastIndex, match.index);
      segments.push(...renderStandardBlocks(before, `std-${blockIndex++}`));
    }

    const dmBody = match[1] ?? match[2];
    const npcId = match[3] ?? match[5];
    const npcBody = match[4] ?? match[6];

    if (dmBody !== undefined) {
      const idx = blockIndex++;
      segments.push(
        <SpoilerCallout
          key={`dm-${idx}`}
          scope={{ kind: "dm" }}
          body={dmBody}
          keyPrefix={`dm-inner-${idx}`}
        />
      );
    } else if (npcId && npcBody !== undefined) {
      const idx = blockIndex++;
      segments.push(
        <SpoilerCallout
          key={`npc-${idx}`}
          scope={{ kind: "npc", npcId }}
          body={npcBody}
          keyPrefix={`npc-inner-${idx}`}
        />
      );
    }

    lastIndex = spoilerBlockRe.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    segments.push(
      ...renderStandardBlocks(cleaned.slice(lastIndex), `std-${blockIndex++}`)
    );
  }

  return <div className="space-y-3">{segments}</div>;
}
