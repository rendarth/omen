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

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("#") &&
      !lines[i].trim().startsWith("> ") &&
      !lines[i].trim().startsWith("- ") &&
      !lines[i].trim().startsWith("* ") &&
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

const SPOILER_BLOCK_RE =
  /(?:<!--\s*dm-only\s*-->([\s\S]*?)<!--\s*\/dm-only\s*-->|:::\s*dm-only\s*\n([\s\S]*?):::|<!--\s*npc:([a-zA-Z0-9_-]+)\s*-->([\s\S]*?)<!--\s*\/npc:\3\s*-->|:::\s*npc:([a-zA-Z0-9_-]+)\s*\n([\s\S]*?):::)/gi;

export function MarkdownProse({ content }: { content: string }) {
  const cleaned = stripFrontmatter(content);
  const segments: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockIndex = 0;

  SPOILER_BLOCK_RE.lastIndex = 0;
  while ((match = SPOILER_BLOCK_RE.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const before = cleaned.slice(lastIndex, match.index);
      segments.push(...renderStandardBlocks(before, `std-${blockIndex++}`));
    }

    const dmBody = match[1] ?? match[2];
    const npcId = match[3] ?? match[5];
    const npcBody = match[4] ?? match[6];

    if (dmBody !== undefined) {
      segments.push(
        <aside
          key={`dm-${blockIndex++}`}
          aria-label="DM Only Spoiler Gate"
          className="my-4 border-l-2 px-4 py-3"
          style={{
            backgroundColor: "var(--spoiler-dm-bg)",
            borderColor: "var(--spoiler-dm-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div className="mb-2 flex items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider"
              style={{
                border: "1px solid var(--spoiler-dm-border)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
                fontFamily: "var(--font-mono)",
              }}
            >
              <Lock className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
              DM Only
            </span>
          </div>
          <div className="space-y-2">
            {renderStandardBlocks(dmBody.trim(), `dm-inner-${blockIndex}`)}
          </div>
        </aside>
      );
    } else if (npcId && npcBody !== undefined) {
      segments.push(
        <aside
          key={`npc-${blockIndex++}`}
          aria-label={`NPC Visible Spoiler Gate: ${npcId}`}
          className="my-4 border-l-2 px-4 py-3"
          style={{
            backgroundColor: "var(--spoiler-npc-bg)",
            borderColor: "var(--spoiler-npc-border)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <div className="mb-2 flex items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider"
              style={{
                border: "1px solid var(--spoiler-npc-border)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-sm)",
                fontFamily: "var(--font-mono)",
              }}
            >
              <Eye className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
              npc:{npcId}
            </span>
          </div>
          <div className="space-y-2">
            {renderStandardBlocks(npcBody.trim(), `npc-inner-${blockIndex}`)}
          </div>
        </aside>
      );
    }

    lastIndex = SPOILER_BLOCK_RE.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    segments.push(
      ...renderStandardBlocks(cleaned.slice(lastIndex), `std-${blockIndex++}`)
    );
  }

  return <div className="space-y-3">{segments}</div>;
}
