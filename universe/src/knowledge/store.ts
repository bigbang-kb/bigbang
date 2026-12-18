// KnowledgeStore: everything universe's agents and UI know about a project
// comes through here. The interface speaks in projects, pages, sections and
// passages; nothing about SQLite or full-text search leaks out, so the backend
// can become a structured knowledge model later without touching callers.
//
// open() binds a reader to one snapshot. A chat run keeps that reader for its
// whole life, so it never mixes the old and new knowledge of a project that is
// republished mid-run.
import type Database from "better-sqlite3";
import type { Db } from "../db/client.js";
import { splitFrontmatter } from "./markdown.js";
import type { Manifest, SkillContext, State } from "./publication.js";
import { readT0Hints, type T0Hints } from "./t0.js";

export interface ProjectSummary {
  slug: string;
  name: string;
  description: string;
  status: "active" | "withdrawn";
}

export interface SourceFreshness {
  id: string;
  revision: string | null;
  from: string | null;
  /** How bigbang read it: git, local-git, url, ... (state.json). */
  kind: string | null;
}

export interface Freshness {
  /** When bigbang (or gravity) generated the knowledge base. */
  generated: string;
  hubCommit: string | null;
  hubDirty: boolean;
  sources: SourceFreshness[];
}

export interface PageInfo {
  path: string;
  title: string;
  summary: string;
  kind: string;
}

export interface ProjectContext {
  slug: string;
  name: string;
  description: string;
  /** The project skill's "About" section (markdown), if bigbang wrote one. */
  about: string | null;
  starterQuestions: string[];
  hints: T0Hints;
  freshness: Freshness;
}

export interface Passage {
  path: string;
  title: string;
  section: string;
  heading: string;
  snippet: string;
}

export interface PageSection {
  slug: string;
  heading: string;
}

export interface PageContent {
  path: string;
  title: string;
  summary: string;
  /** The page without its frontmatter, or just the requested section. */
  text: string;
  /** The section read, or null for the whole page. */
  section: string | null;
  sections: PageSection[];
}

/** One project's knowledge at one snapshot. */
export interface ProjectKnowledge {
  readonly slug: string;
  readonly snapshotId: string;
  context(): ProjectContext;
  listPages(filter?: { kind?: string }): PageInfo[];
  /** Null when the page (or section) doesn't exist in this snapshot. */
  readPage(path: string, section?: string): PageContent | null;
  search(query: string, limit: number): Passage[];
}

export interface KnowledgeStore {
  listProjects(): ProjectSummary[];
  /** The project's knowledge at `snapshotId`, or at its active snapshot. Null if unknown. */
  open(slug: string, snapshotId?: string): ProjectKnowledge | null;
}

const MAX_SEARCH_RESULTS = 10;
const MAX_QUERY_TERMS = 16;

export class SqliteKnowledgeStore implements KnowledgeStore {
  private readonly sqlite: Database.Database;

  constructor(db: Db) {
    this.sqlite = db.$client;
  }

  listProjects(): ProjectSummary[] {
    return this.sqlite
      .prepare("SELECT slug, name, description, status FROM projects ORDER BY name COLLATE NOCASE")
      .all() as ProjectSummary[];
  }

  open(slug: string, snapshotId?: string): ProjectKnowledge | null {
    const row = snapshotId
      ? this.sqlite.prepare("SELECT id FROM snapshots WHERE id = ? AND project_slug = ?").get(snapshotId, slug)
      : this.sqlite
          .prepare("SELECT active_snapshot_id AS id FROM projects WHERE slug = ? AND active_snapshot_id IS NOT NULL")
          .get(slug);
    const id = (row as { id: string } | undefined)?.id;
    return id ? new SqliteProjectKnowledge(this.sqlite, slug, id) : null;
  }
}

interface SnapshotRow {
  manifest_generated: string;
  hub_commit: string | null;
  hub_dirty: number;
  t0_yaml: string;
  manifest_json: string;
  state_json: string;
  context_json: string;
  name: string;
  description: string;
}

class SqliteProjectKnowledge implements ProjectKnowledge {
  private cachedContext: ProjectContext | null = null;

  constructor(
    private readonly sqlite: Database.Database,
    readonly slug: string,
    readonly snapshotId: string,
  ) {}

  context(): ProjectContext {
    if (this.cachedContext) return this.cachedContext;
    const row = this.sqlite
      .prepare(
        `SELECT s.manifest_generated, s.hub_commit, s.hub_dirty, s.t0_yaml, s.manifest_json, s.state_json, s.context_json,
                p.name, p.description
           FROM snapshots s JOIN projects p ON p.slug = s.project_slug
          WHERE s.id = ?`,
      )
      .get(this.snapshotId) as SnapshotRow;
    const manifest = JSON.parse(row.manifest_json) as Manifest;
    const state = JSON.parse(row.state_json) as State;
    const context = JSON.parse(row.context_json) as SkillContext;
    const hints = readT0Hints(row.t0_yaml);

    this.cachedContext = {
      slug: this.slug,
      name: row.name,
      description: row.description || (typeof manifest.project.description === "string" ? manifest.project.description : ""),
      about: context.about,
      starterQuestions: context.good_questions,
      hints,
      freshness: {
        generated: row.manifest_generated,
        hubCommit: row.hub_commit,
        hubDirty: row.hub_dirty === 1,
        sources: Object.entries(state.sources ?? {})
          .map(([id, s]) => ({
            id,
            revision: typeof s.revision === "string" ? s.revision : null,
            // state.json records `from` for collection repos; T0 has it for the others.
            from: typeof s.from === "string" ? s.from : (hints.sources[id]?.from ?? null),
            kind: typeof s.kind === "string" ? s.kind : null,
          }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      },
    };
    return this.cachedContext;
  }

  listPages(filter: { kind?: string } = {}): PageInfo[] {
    const sql = `SELECT path, title, summary, kind FROM pages WHERE snapshot_id = ?${filter.kind ? " AND kind = ?" : ""} ORDER BY path`;
    const params = filter.kind ? [this.snapshotId, filter.kind] : [this.snapshotId];
    return this.sqlite.prepare(sql).all(...params) as PageInfo[];
  }

  readPage(path: string, section?: string): PageContent | null {
    const page = this.sqlite
      .prepare("SELECT path, title, summary, content FROM pages WHERE snapshot_id = ? AND path = ?")
      .get(this.snapshotId, path) as { path: string; title: string; summary: string; content: string } | undefined;
    if (!page) return null;

    const sections = this.sqlite
      .prepare(
        "SELECT section_slug AS slug, heading, text FROM page_sections WHERE snapshot_id = ? AND path = ? ORDER BY position",
      )
      .all(this.snapshotId, path) as (PageSection & { text: string })[];
    const outline = sections.map(({ slug, heading }) => ({ slug, heading }));

    if (section) {
      const wanted = section.toLowerCase();
      const found = sections.find((s) => s.slug === wanted || s.heading.toLowerCase() === wanted);
      if (!found) return null;
      const text = found.heading ? `## ${found.heading}\n\n${found.text}` : found.text;
      return { path: page.path, title: page.title, summary: page.summary, text, section: found.slug, sections: outline };
    }
    return {
      path: page.path,
      title: page.title,
      summary: page.summary,
      text: splitFrontmatter(page.content).body.trim(),
      section: null,
      sections: outline,
    };
  }

  search(query: string, limit: number): Passage[] {
    const match = toMatchExpression(query);
    if (!match) return [];
    const k = Math.max(1, Math.min(limit, MAX_SEARCH_RESULTS));
    // bm25 weights: title, summary and heading count more than body text.
    return this.sqlite
      .prepare(
        `SELECT path, title, section_slug AS section, heading,
                snippet(page_sections_fts, 6, '', '', ' … ', 48) AS snippet
           FROM page_sections_fts
          WHERE page_sections_fts MATCH ? AND snapshot_id = ?
          ORDER BY bm25(page_sections_fts, 0, 0, 0, 6.0, 3.0, 4.0, 1.0)
          LIMIT ?`,
      )
      .all(match, this.snapshotId, k) as Passage[];
  }
}

/**
 * Turns free text from a person or a model into a safe FTS5 expression: the
 * words, each quoted (so FTS operators and syntax in the input do nothing),
 * joined with OR and ranked by bm25. Null when there are no words.
 */
export function toMatchExpression(query: string): string | null {
  const words = query.match(/[\p{L}\p{N}_]+/gu) ?? [];
  const unique = [...new Set(words.map((w) => w.toLowerCase()))].slice(0, MAX_QUERY_TERMS);
  return unique.length ? unique.map((w) => `"${w}"`).join(" OR ") : null;
}
