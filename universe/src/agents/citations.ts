// Citations in an agent's answer, and whether each is backed by evidence.
//
// Grammar:
//   [kb:<page-path>]  [kb:<page-path>#<section>]
//   [src:<source-id>:<path>]  [src:<source-id>:<path>#L<a>]  [src:<source-id>:<path>#L<a>-L<b>]
//   [<source-id>:<path>#L<a>-L<b>]   the KB's own form; only for source ids the project has
//
// A citation is verified only if the agent retrieved what it cites in this
// conversation. A real page that was never read is NOT verified.
import { slugify } from "../knowledge/markdown.js";
import type { EvidenceRecord } from "./evidence.js";

export interface KbCitation {
  kind: "kb";
  raw: string;
  /** Where the citation is in the answer text. */
  start: number;
  end: number;
  path: string;
  section: string | null;
}

export interface SrcCitation {
  kind: "src";
  raw: string;
  start: number;
  end: number;
  sourceId: string;
  path: string;
  lineStart: number | null;
  lineEnd: number | null;
}

export type Citation = KbCitation | SrcCitation;

export type UnverifiedReason = "not_retrieved" | "lines_outside" | "wrong_revision" | "unknown_page" | "unknown_source";

export type Verification = { verified: true } | { verified: false; reason: UnverifiedReason };

/** What the snapshot an answer was written from contains. */
export interface SnapshotFacts {
  pages: ReadonlySet<string>;
  /** Source id → the revision the knowledge base was built from. */
  sources: ReadonlyMap<string, string | null>;
}

const CITATION = /\[(?:kb:([^\]\s#]+)(?:#([^\]]+))?|(src:)?([a-z0-9][a-z0-9._-]*):([^\]\s#]+)(?:#L(\d+)(?:-L?(\d+))?)?)\]/gi;

/**
 * Finds the citations in an answer, outside code. The KB's own form counts
 * only for the project's source ids, so ordinary bracketed text isn't taken
 * for a citation.
 */
export function parseCitations(text: string, knownSources: ReadonlySet<string>): Citation[] {
  const code = codeRanges(text);
  const inCode = (i: number) => code.some(([s, e]) => i >= s && i < e);
  const found: Citation[] = [];

  for (const m of text.matchAll(CITATION)) {
    const start = m.index;
    if (inCode(start)) continue;
    const raw = m[0];
    const end = start + raw.length;
    if (m[1] !== undefined) {
      found.push({ kind: "kb", raw, start, end, path: m[1], section: m[2]?.trim() || null });
      continue;
    }
    const prefixed = m[3] !== undefined;
    const sourceId = m[4]!;
    if (!prefixed && (sourceId.toLowerCase() === "kb" || !knownSources.has(sourceId))) continue;
    const lineStart = m[6] ? Number(m[6]) : null;
    const lineEnd = m[7] ? Number(m[7]) : lineStart;
    found.push({ kind: "src", raw, start, end, sourceId, path: m[5]!, lineStart, lineEnd });
  }
  return found;
}

export function verifyCitation(c: Citation, evidence: EvidenceRecord, facts: SnapshotFacts): Verification {
  if (c.kind === "kb") {
    if (!facts.pages.has(c.path)) return { verified: false, reason: "unknown_page" };
    const read = evidence.kb(c.path);
    if (read.length === 0) return { verified: false, reason: "not_retrieved" };
    if (c.section === null || read.some((e) => e.section === null)) return { verified: true };
    const wanted = slugify(c.section);
    return read.some((e) => e.section === wanted || e.section === c.section)
      ? { verified: true }
      : { verified: false, reason: "not_retrieved" };
  }

  if (!facts.sources.has(c.sourceId)) return { verified: false, reason: "unknown_source" };
  const retrieved = evidence.src(c.sourceId, c.path);
  if (retrieved.length === 0) return { verified: false, reason: "not_retrieved" };
  const pinned = facts.sources.get(c.sourceId) ?? null;
  const atRevision = retrieved.filter((e) => e.revision === pinned);
  if (atRevision.length === 0) return { verified: false, reason: "wrong_revision" };
  if (c.lineStart === null) return { verified: true };

  const lo = Math.min(c.lineStart, c.lineEnd ?? c.lineStart);
  const hi = Math.max(c.lineStart, c.lineEnd ?? c.lineStart);
  return linesCovered(lo, hi, atRevision) ? { verified: true } : { verified: false, reason: "lines_outside" };
}

/** Whether every line lo..hi was returned by some retrieval (a whole file covers all). */
function linesCovered(lo: number, hi: number, ranges: { lineStart: number | null; lineEnd: number | null }[]): boolean {
  if (ranges.some((r) => r.lineStart === null)) return true;
  const sorted = ranges
    .map((r) => [r.lineStart!, r.lineEnd ?? r.lineStart!] as const)
    .sort((a, b) => a[0] - b[0]);
  let covered = lo - 1;
  for (const [s, e] of sorted) {
    if (s > covered + 1) break;
    covered = Math.max(covered, e);
    if (covered >= hi) return true;
  }
  return covered >= hi;
}

/** [start, end) ranges of fenced code blocks and inline code spans. */
function codeRanges(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  const fence = /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/gm;
  for (const m of text.matchAll(fence)) ranges.push([m.index, m.index + m[0].length]);
  const inline = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;
  for (const m of text.matchAll(inline)) {
    if (!ranges.some(([s, e]) => m.index >= s && m.index < e)) ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}
