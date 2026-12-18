// Database migrations, applied in order at startup. SQLite's user_version
// records how many have run. Never edit a migration once it has shipped; add a
// new one. Keep src/db/schema.ts in step (test/db.test.ts checks this).

export const MIGRATIONS: readonly string[] = [
  // 1: instance, projects, knowledge snapshots, agents.
  `
  CREATE TABLE instance (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    hub_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE projects (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'withdrawn')),
    active_snapshot_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE snapshots (
    id TEXT PRIMARY KEY,
    project_slug TEXT NOT NULL REFERENCES projects(slug),
    content_hash TEXT NOT NULL,
    manifest_generated TEXT NOT NULL,
    bigbang_version TEXT NOT NULL,
    hub_commit TEXT,
    hub_dirty INTEGER NOT NULL,
    t0_yaml TEXT NOT NULL,
    manifest_json TEXT NOT NULL,
    state_json TEXT NOT NULL,
    context_json TEXT NOT NULL,
    origin TEXT NOT NULL CHECK (origin IN ('local', 'token')),
    received_at TEXT NOT NULL
  );
  CREATE INDEX snapshots_project ON snapshots(project_slug, received_at);

  CREATE TABLE pages (
    snapshot_id TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, path)
  );

  CREATE TABLE page_sections (
    snapshot_id TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    section_slug TEXT NOT NULL,
    heading TEXT NOT NULL,
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, path, section_slug)
  );

  -- Full-text search over page sections. Rows are added with the snapshot and
  -- removed with it (see knowledge/registry.ts); the columns marked UNINDEXED
  -- only identify the section.
  CREATE VIRTUAL TABLE page_sections_fts USING fts5(
    snapshot_id UNINDEXED,
    path UNINDEXED,
    section_slug UNINDEXED,
    title,
    summary,
    heading,
    text,
    tokenize = 'porter unicode61'
  );

  CREATE TABLE agents (
    id TEXT PRIMARY KEY,
    project_slug TEXT NOT NULL UNIQUE REFERENCES projects(slug),
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'archived')),
    current_version_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE agent_versions (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agents(id),
    version INTEGER NOT NULL,
    template_version INTEGER NOT NULL,
    model TEXT NOT NULL,
    effort TEXT NOT NULL,
    permissions_json TEXT NOT NULL,
    persona_hint TEXT,
    config_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (agent_id, version)
  );
  `,
];
