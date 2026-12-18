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

  // 2: conversations, and what every agent run did and relied on.
  `
  CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agents(id),
    agent_version_id TEXT NOT NULL REFERENCES agent_versions(id),
    title TEXT NOT NULL,
    user TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX conversations_agent ON conversations(agent_id, updated_at);

  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (conversation_id, position)
  );

  CREATE TABLE runs (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    message_id TEXT,
    agent_version_id TEXT NOT NULL REFERENCES agent_versions(id),
    snapshot_id TEXT NOT NULL REFERENCES snapshots(id),
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('running', 'ok', 'error', 'aborted', 'limit')),
    steps INTEGER NOT NULL DEFAULT 0,
    input_tokens INTEGER,
    output_tokens INTEGER,
    cache_read_tokens INTEGER,
    latency_ms INTEGER,
    error TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX runs_conversation ON runs(conversation_id, created_at);
  CREATE INDEX runs_snapshot ON runs(snapshot_id, created_at);

  CREATE TABLE tool_calls (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    tool TEXT NOT NULL,
    input_json TEXT NOT NULL,
    refs_json TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    ok INTEGER NOT NULL
  );

  -- What the agent retrieved in a conversation. A citation is verified only
  -- against this record (see agents/citations.ts).
  CREATE TABLE evidence (
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('kb', 'src')),
    path TEXT NOT NULL,
    section_slug TEXT,
    source_id TEXT,
    revision TEXT,
    line_start INTEGER,
    line_end INTEGER
  );
  CREATE INDEX evidence_conversation ON evidence(conversation_id);

  CREATE TABLE citations (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    raw TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('kb', 'src')),
    verified INTEGER NOT NULL,
    reason TEXT
  );

  CREATE TABLE feedback (
    message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating IN (-1, 1)),
    comment TEXT,
    created_at TEXT NOT NULL
  );
  `,
  // 3: conversations belong to whoever started them (a browser, for now).
  `
  ALTER TABLE conversations ADD COLUMN owner TEXT;
  CREATE INDEX conversations_owner ON conversations (agent_id, owner, updated_at);
  `,
];
