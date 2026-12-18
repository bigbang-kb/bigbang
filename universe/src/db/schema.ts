// Drizzle table definitions, used for typed queries. The tables themselves are
// created by src/db/migrations.ts; keep both in step. The full-text table
// page_sections_fts is queried with raw SQL in knowledge/store.ts.
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const instance = sqliteTable("instance", {
  id: integer("id").primaryKey(),
  hubId: text("hub_id").notNull(),
  createdAt: text("created_at").notNull(),
});

export const projects = sqliteTable("projects", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  status: text("status", { enum: ["active", "withdrawn"] }).notNull(),
  activeSnapshotId: text("active_snapshot_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const snapshots = sqliteTable("snapshots", {
  id: text("id").primaryKey(),
  projectSlug: text("project_slug").notNull(),
  contentHash: text("content_hash").notNull(),
  manifestGenerated: text("manifest_generated").notNull(),
  bigbangVersion: text("bigbang_version").notNull(),
  hubCommit: text("hub_commit"),
  hubDirty: integer("hub_dirty", { mode: "boolean" }).notNull(),
  t0Yaml: text("t0_yaml").notNull(),
  manifestJson: text("manifest_json").notNull(),
  stateJson: text("state_json").notNull(),
  contextJson: text("context_json").notNull(),
  origin: text("origin", { enum: ["local", "token"] }).notNull(),
  receivedAt: text("received_at").notNull(),
});

export const pages = sqliteTable(
  "pages",
  {
    snapshotId: text("snapshot_id").notNull(),
    path: text("path").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    kind: text("kind").notNull(),
    content: text("content").notNull(),
  },
  (t) => [primaryKey({ columns: [t.snapshotId, t.path] })],
);

export const pageSections = sqliteTable(
  "page_sections",
  {
    snapshotId: text("snapshot_id").notNull(),
    path: text("path").notNull(),
    sectionSlug: text("section_slug").notNull(),
    heading: text("heading").notNull(),
    position: integer("position").notNull(),
    text: text("text").notNull(),
  },
  (t) => [primaryKey({ columns: [t.snapshotId, t.path, t.sectionSlug] })],
);

export const agents = sqliteTable("agents", {
  id: text("id").primaryKey(),
  projectSlug: text("project_slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  status: text("status", { enum: ["active", "archived"] }).notNull(),
  currentVersionId: text("current_version_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const agentVersions = sqliteTable("agent_versions", {
  id: text("id").primaryKey(),
  agentId: text("agent_id").notNull(),
  version: integer("version").notNull(),
  templateVersion: integer("template_version").notNull(),
  model: text("model").notNull(),
  effort: text("effort").notNull(),
  permissionsJson: text("permissions_json").notNull(),
  personaHint: text("persona_hint"),
  configHash: text("config_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

/** Every Drizzle table, for the schema-vs-migrations test. */
export const ALL_TABLES = { instance, projects, snapshots, pages, pageSections, agents, agentVersions };
