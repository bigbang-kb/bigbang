// Turning an answer's citation tokens into chips, and naming what the agent did.
import type { CitationDto } from "../../../src/shared/api.js";

/** A citation as the chip shows it. While the answer streams, it isn't checked yet. */
export type ChipCitation = CitationDto | { raw: string; kind: "kb" | "src"; pending: true };

export const CITE_HREF = "#cite-";

// The prefixed forms, recognisable before the server has checked anything.
const PREFIXED = /\[(?:kb|src):[^\]\s]+\]/g;

/**
 * Replaces each citation token in the answer (outside fenced code) with a
 * link "#cite-<n>", which the renderer draws as a chip. Before the checked
 * citations arrive, prefixed tokens show as pending chips.
 */
export function linkCitations(text: string, checked: CitationDto[] | null): { text: string; chips: ChipCitation[] } {
  const chips: ChipCitation[] = [];
  const index = new Map<string, number>();
  const chipFor = (c: ChipCitation) => {
    let n = index.get(c.raw);
    if (n === undefined) {
      n = chips.push(c) - 1;
      index.set(c.raw, n);
    }
    return `[${n + 1}](${CITE_HREF}${n})`;
  };

  const linkSegment = (segment: string) => {
    if (checked) {
      let out = segment;
      for (const c of checked) out = out.split(c.raw).join(chipFor(c));
      return out;
    }
    return segment.replace(PREFIXED, (raw) => chipFor({ raw, kind: raw.startsWith("[kb:") ? "kb" : "src", pending: true }));
  };

  // Odd segments are fenced code blocks: left alone.
  const parts = text.split(/(^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*(?:```|~~~)[ \t]*$|(?![\s\S])))/m);
  const out = parts.map((part, i) => (i % 2 === 1 ? part : linkSegment(part))).join("");
  return { text: out, chips };
}

/** A short label for a chip: the page (and section), or the file (and lines). */
export function chipLabel(c: ChipCitation): string {
  if ("page" in c && c.page) {
    const page = basename(c.page.path).replace(/\.md$/, "");
    return c.page.section ? `${page} › ${c.page.section}` : page;
  }
  if ("source" in c && c.source) {
    const { path, lineStart, lineEnd } = c.source;
    const lines = lineStart === null ? "" : lineEnd !== null && lineEnd !== lineStart ? `:${lineStart}-${lineEnd}` : `:${lineStart}`;
    return `${basename(path)}${lines}`;
  }
  return c.raw.slice(1, -1).replace(/^(kb|src):/, "");
}

export const UNVERIFIED_REASONS: Record<NonNullable<CitationDto["reason"]>, string> = {
  not_retrieved: "The agent didn't read this in this conversation.",
  lines_outside: "The agent didn't read these lines.",
  wrong_revision: "The agent read a different version of this file.",
  unknown_page: "There is no such page in the knowledge base.",
  unknown_source: "There is no such source in this project.",
};

/** What a tool call did, in plain words. */
export function toolActivity(tool: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  switch (tool) {
    case "search_kb":
      return typeof i.query === "string" ? `Searched the knowledge base for “${i.query}”` : "Searching the knowledge base";
    case "read_page": {
      if (typeof i.path !== "string") return "Reading a page";
      return typeof i.section === "string" && i.section ? `Read ${i.path} › ${i.section}` : `Read ${i.path}`;
    }
    case "list_pages":
      return typeof i.kind === "string" && i.kind ? `Listed the ${i.kind} pages` : "Listed the pages";
    case "read_source": {
      if (typeof i.path !== "string") return "Reading source code";
      const where = typeof i.source === "string" ? `${i.source}: ${i.path}` : i.path;
      const from = typeof i.startLine === "number" ? i.startLine : null;
      const to = typeof i.endLine === "number" ? i.endLine : null;
      return `Read the code in ${where}${from ? `, lines ${from}–${to ?? "…"}` : ""}`;
    }
    default:
      return `Used ${tool}`;
  }
}

function basename(p: string): string {
  return p.split("/").pop() ?? p;
}
