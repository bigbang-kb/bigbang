// The evidence record: everything an agent retrieved in one conversation.
// Citations are verified only against it, so an answer can't cite a page or
// file the agent never read (see citations.ts).

export interface KbEvidence {
  kind: "kb";
  path: string;
  /** The section returned, or null when the whole page was read. */
  section: string | null;
}

export interface SrcEvidence {
  kind: "src";
  sourceId: string;
  path: string;
  revision: string | null;
  /** The lines returned, or null for the whole file. */
  lineStart: number | null;
  lineEnd: number | null;
}

export type Evidence = KbEvidence | SrcEvidence;

export class EvidenceRecord {
  private readonly items: Evidence[] = [];

  constructor(initial: Evidence[] = []) {
    this.items.push(...initial);
  }

  add(...items: Evidence[]): void {
    this.items.push(...items);
  }

  all(): readonly Evidence[] {
    return this.items;
  }

  kb(path: string): KbEvidence[] {
    return this.items.filter((e): e is KbEvidence => e.kind === "kb" && e.path === path);
  }

  src(sourceId: string, path: string): SrcEvidence[] {
    return this.items.filter((e): e is SrcEvidence => e.kind === "src" && e.sourceId === sourceId && e.path === path);
  }
}

// [microservices-demo:src/frontend/main.go#L149-L163], the way KB pages cite sources.
const KB_STYLE_SOURCE_CITATION = /\[([a-z0-9][a-z0-9._-]*):([^\]\s#]+)(?:#L(\d+)(?:-L?(\d+))?)?\]/g;

/**
 * The source citations inside a KB page the agent read. Repeating one is
 * grounded in what the agent retrieved, so each becomes src evidence at the
 * revision the knowledge base was built from.
 */
export function sourceCitationsInPage(text: string, revisions: ReadonlyMap<string, string | null>): SrcEvidence[] {
  const found: SrcEvidence[] = [];
  for (const m of text.matchAll(KB_STYLE_SOURCE_CITATION)) {
    const sourceId = m[1]!;
    if (!revisions.has(sourceId)) continue;
    const start = m[3] ? Number(m[3]) : null;
    const end = m[4] ? Number(m[4]) : start;
    found.push({ kind: "src", sourceId, path: m[2]!, revision: revisions.get(sourceId) ?? null, lineStart: start, lineEnd: end });
  }
  return found;
}
