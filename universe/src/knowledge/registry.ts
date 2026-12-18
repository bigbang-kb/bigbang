// The Knowledge Registry: stores what bigbang publishes and keeps one active
// snapshot per project. A snapshot is never changed after it's written; a new
// publication adds a snapshot and switches the project to it in one
// transaction, so a reader sees either the old knowledge or the new, never a
// mix. It announces changes on the event bus and knows nothing about agents.
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Db } from "../db/client.js";
import type { EventBus } from "../events.js";
import { splitFrontmatter, splitSections } from "./markdown.js";
import { contentHash, type PublishPublication, type WithdrawPublication } from "./publication.js";

export type PublishStatus = "created" | "updated" | "restored" | "unchanged" | "ignored_older";

export interface PublishResult {
  status: PublishStatus;
  project: string;
  snapshotId: string | null;
}

export type Origin = "local" | "token";

/** The publication comes from a different hub than the one this universe serves. */
export class HubMismatchError extends Error {
  constructor(
    readonly expected: string,
    readonly received: string,
  ) {
    super(`this universe serves hub ${expected}, not ${received}`);
  }
}

export class UnknownProjectError extends Error {
  constructor(readonly slug: string) {
    super(`no project "${slug}" has been published here`);
  }
}

interface ProjectRow {
  slug: string;
  status: "active" | "withdrawn";
  active_snapshot_id: string | null;
}

interface ActiveSnapshotRow {
  content_hash: string;
  manifest_generated: string;
}

export class KnowledgeRegistry {
  private readonly sqlite: Database.Database;

  constructor(
    db: Db,
    private readonly events: EventBus,
    private readonly options: { allowAnyHub: boolean; now?: () => Date } = { allowAnyHub: false },
  ) {
    this.sqlite = db.$client;
  }

  publish(p: PublishPublication, origin: Origin): PublishResult {
    const slug = p.project.slug;
    const now = this.now();
    const hash = contentHash(p);

    const result = this.sqlite.transaction((): PublishResult & { change?: "created" | "updated" | "restored" } => {
      this.checkHub(p.hub.id, now);
      const project = this.sqlite
        .prepare("SELECT slug, status, active_snapshot_id FROM projects WHERE slug = ?")
        .get(slug) as ProjectRow | undefined;
      const active = project?.active_snapshot_id
        ? (this.sqlite
            .prepare("SELECT content_hash, manifest_generated FROM snapshots WHERE id = ?")
            .get(project.active_snapshot_id) as ActiveSnapshotRow | undefined)
        : undefined;
      const withdrawn = project?.status === "withdrawn";

      if (active && !withdrawn) {
        if (active.content_hash === hash) {
          return { status: "unchanged", project: slug, snapshotId: project!.active_snapshot_id };
        }
        if (Date.parse(p.manifest.generated) < Date.parse(active.manifest_generated)) {
          return { status: "ignored_older", project: slug, snapshotId: project!.active_snapshot_id };
        }
      }

      const name = p.project.name || p.manifest.project.name || slug;
      const description = p.project.description || p.manifest.project.description || "";
      if (!project) {
        this.sqlite
          .prepare(
            "INSERT INTO projects (slug, name, description, status, active_snapshot_id, created_at, updated_at) VALUES (?, ?, ?, 'active', NULL, ?, ?)",
          )
          .run(slug, name, description, now, now);
      }
      // A project coming back with the knowledge it had keeps that snapshot.
      const snapshotId =
        active && withdrawn && active.content_hash === hash ? project!.active_snapshot_id! : this.insertSnapshot(p, hash, origin, now);
      this.sqlite
        .prepare(
          "UPDATE projects SET name = ?, description = ?, status = 'active', active_snapshot_id = ?, updated_at = ? WHERE slug = ?",
        )
        .run(name, description, snapshotId, now, slug);
      const change = !project ? "created" : withdrawn ? "restored" : "updated";
      return { status: change, project: slug, snapshotId, change };
    })();

    if (result.change && result.snapshotId) {
      this.events.emit("knowledgeAvailable", { slug, snapshotId: result.snapshotId, change: result.change });
    }
    return { status: result.status, project: result.project, snapshotId: result.snapshotId };
  }

  /** Marks the project withdrawn. Its snapshots stay, so old conversations still resolve. */
  withdraw(p: WithdrawPublication): void {
    const slug = p.project.slug;
    const now = this.now();
    const changed = this.sqlite.transaction(() => {
      this.checkHub(p.hub.id, now);
      const project = this.sqlite.prepare("SELECT status FROM projects WHERE slug = ?").get(slug) as
        | Pick<ProjectRow, "status">
        | undefined;
      if (!project) throw new UnknownProjectError(slug);
      if (project.status === "withdrawn") return false;
      this.sqlite.prepare("UPDATE projects SET status = 'withdrawn', updated_at = ? WHERE slug = ?").run(now, slug);
      return true;
    })();
    if (changed) this.events.emit("knowledgeWithdrawn", { slug });
  }

  /** The first publication decides which hub this universe serves. */
  private checkHub(hubId: string, now: string): void {
    const row = this.sqlite.prepare("SELECT hub_id FROM instance WHERE id = 1").get() as { hub_id: string } | undefined;
    if (!row) {
      this.sqlite.prepare("INSERT INTO instance (id, hub_id, created_at) VALUES (1, ?, ?)").run(hubId, now);
    } else if (row.hub_id !== hubId && !this.options.allowAnyHub) {
      throw new HubMismatchError(row.hub_id, hubId);
    }
  }

  private insertSnapshot(p: PublishPublication, hash: string, origin: Origin, now: string): string {
    const id = `snap_${randomUUID()}`;
    this.sqlite
      .prepare(
        `INSERT INTO snapshots (id, project_slug, content_hash, manifest_generated, bigbang_version, hub_commit, hub_dirty,
           t0_yaml, manifest_json, state_json, context_json, origin, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        p.project.slug,
        hash,
        p.manifest.generated,
        p.bigbang.version,
        p.hub.commit ?? null,
        p.hub.dirty ? 1 : 0,
        p.t0_yaml,
        JSON.stringify(p.manifest),
        JSON.stringify(p.state),
        JSON.stringify(p.context),
        origin,
        now,
      );

    // The manifest describes pages (title, summary, kind); the page itself is
    // the fallback when the manifest doesn't list it.
    const described = new Map(p.manifest.pages.map((mp) => [mp.path, mp]));
    const insertPage = this.sqlite.prepare(
      "INSERT INTO pages (snapshot_id, path, title, summary, kind, content) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertSection = this.sqlite.prepare(
      "INSERT INTO page_sections (snapshot_id, path, section_slug, heading, position, text) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertFts = this.sqlite.prepare(
      "INSERT INTO page_sections_fts (snapshot_id, path, section_slug, title, summary, heading, text) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );

    for (const page of p.pages) {
      const { frontmatter, body } = splitFrontmatter(page.content);
      const meta = described.get(page.path);
      const title = str(meta?.title) ?? str(frontmatter.title) ?? page.path;
      const summary = str(meta?.summary) ?? str(frontmatter.summary) ?? "";
      const kind = str(meta?.kind) ?? kindFromPath(page.path);
      insertPage.run(id, page.path, title, summary, kind, page.content);
      for (const section of splitSections(body)) {
        insertSection.run(id, page.path, section.slug, section.heading, section.position, section.text);
        insertFts.run(id, page.path, section.slug, title, summary, section.heading, section.text);
      }
    }
    return id;
  }

  private now(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

/** components/x.md → component, apis/x.md → api, data/x.md → data, else the page name. */
function kindFromPath(p: string): string {
  const folder = p.includes("/") ? p.split("/")[0]! : null;
  if (folder === "components") return "component";
  if (folder === "apis") return "api";
  if (folder === "data") return "data";
  return p.replace(/\.md$/, "").split("/").pop()!;
}
