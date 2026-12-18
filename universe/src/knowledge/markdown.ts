// Reading knowledge base pages: frontmatter, and splitting a page into the
// sections that search returns and the agent reads.
import { parse as parseYaml } from "yaml";

export interface Frontmatter {
  title?: string;
  summary?: string;
  [key: string]: unknown;
}

export interface Section {
  /** "intro" for the text before the first ## heading. Unique within the page. */
  slug: string;
  heading: string;
  /** 0-based order in the page. */
  position: number;
  text: string;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** The page's frontmatter (empty if missing or invalid) and its body without it. */
export function splitFrontmatter(content: string): { frontmatter: Frontmatter; body: string } {
  const m = content.match(FRONTMATTER);
  if (!m) return { frontmatter: {}, body: content };
  let frontmatter: Frontmatter = {};
  try {
    const parsed: unknown = parseYaml(m[1]!);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) frontmatter = parsed as Frontmatter;
  } catch {
    // bigbang quotes its frontmatter, but a hand edit can break it: treat as none.
  }
  return { frontmatter, body: content.slice(m[0].length) };
}

/**
 * Splits a page body at its ## headings (outside fenced code). The # title
 * line and anything before the first ## form the "intro" section.
 */
export function splitSections(body: string): Section[] {
  const sections: Section[] = [];
  const used = new Set<string>();
  let current: { heading: string; lines: string[] } = { heading: "", lines: [] };
  let fence: string | null = null;

  const flush = () => {
    const text = current.lines.join("\n").trim();
    if (!current.heading && !text) return;
    const base = current.heading ? slugify(current.heading) || "section" : "intro";
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    sections.push({ slug, heading: current.heading, position: sections.length, text });
  };

  for (const line of body.split(/\r?\n/)) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!;
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
    }
    const heading = fence === null ? line.match(/^##\s+(.+?)\s*#*\s*$/) : null;
    if (heading) {
      flush();
      current = { heading: heading[1]!, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  flush();
  return sections;
}

/** "Where it runs & how to observe it" → "where-it-runs-how-to-observe-it". */
export function slugify(heading: string): string {
  return heading
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}
