// The Agent Manager: universe owns its agents. Nobody creates one by hand.
// When bigbang publishes a project, the manager creates that project's agent
// from universe's own template and settings; it archives the agent when the
// project is withdrawn and restores it when it comes back. Whenever the
// agent's configuration changes (template, model, effort, permissions or the
// team's persona hint), the agent gets a new version.
//
// v0: exactly one agent per project.
import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Config } from "../config.js";
import type { Db } from "../db/client.js";
import type { EventBus } from "../events.js";
import { canonicalJson } from "../knowledge/publication.js";
import type { KnowledgeStore } from "../knowledge/store.js";
import { TEMPLATE_VERSION } from "./templates/knowledge-agent.js";

export interface AgentPermissions {
  /** May read the project's source code at the revision the knowledge base was built from. */
  readSources: boolean;
}

/** What universe decides for every agent. */
export interface AgentDefaults {
  templateVersion: number;
  model: string;
  effort: string;
  permissions: AgentPermissions;
}

export interface AgentVersion {
  id: string;
  version: number;
  templateVersion: number;
  model: string;
  effort: string;
  permissions: AgentPermissions;
  personaHint: string | null;
  createdAt: string;
}

export interface Agent {
  id: string;
  projectSlug: string;
  name: string;
  description: string;
  status: "active" | "archived";
  current: AgentVersion;
  createdAt: string;
  updatedAt: string;
}

export function agentDefaults(config: Config): AgentDefaults {
  return {
    templateVersion: TEMPLATE_VERSION,
    model: config.model,
    effort: config.effort,
    permissions: { readSources: config.readSources },
  };
}

interface AgentRow {
  id: string;
  project_slug: string;
  name: string;
  description: string;
  status: "active" | "archived";
  created_at: string;
  updated_at: string;
  v_id: string;
  v_version: number;
  v_template_version: number;
  v_model: string;
  v_effort: string;
  v_permissions_json: string;
  v_persona_hint: string | null;
  v_config_hash: string;
  v_created_at: string;
}

const AGENT_SELECT = `
  SELECT a.id, a.project_slug, a.name, a.description, a.status, a.created_at, a.updated_at,
         v.id AS v_id, v.version AS v_version, v.template_version AS v_template_version, v.model AS v_model,
         v.effort AS v_effort, v.permissions_json AS v_permissions_json, v.persona_hint AS v_persona_hint,
         v.config_hash AS v_config_hash, v.created_at AS v_created_at
    FROM agents a JOIN agent_versions v ON v.id = a.current_version_id`;

export class AgentManager {
  private readonly sqlite: Database.Database;

  constructor(
    db: Db,
    private readonly knowledge: KnowledgeStore,
    private readonly defaults: AgentDefaults,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.sqlite = db.$client;
  }

  /** Reacts to the knowledge layer's events. Call once at startup. */
  subscribe(events: EventBus): void {
    events.on("knowledgeAvailable", ({ slug }) => this.ensureAgent(slug));
    events.on("knowledgeWithdrawn", ({ slug }) => this.archive(slug));
  }

  /**
   * Brings every agent up to universe's current settings, e.g. after an
   * upgrade changed the template or the operator changed the model.
   */
  syncAll(): void {
    const rows = this.sqlite.prepare("SELECT project_slug FROM agents").all() as { project_slug: string }[];
    for (const { project_slug } of rows) this.syncVersion(project_slug);
  }

  list(options: { includeArchived?: boolean } = {}): Agent[] {
    const where = options.includeArchived ? "" : " WHERE a.status = 'active'";
    const rows = this.sqlite.prepare(`${AGENT_SELECT}${where} ORDER BY a.name COLLATE NOCASE`).all() as AgentRow[];
    return rows.map(toAgent);
  }

  get(agentId: string): Agent | null {
    const row = this.sqlite.prepare(`${AGENT_SELECT} WHERE a.id = ?`).get(agentId) as AgentRow | undefined;
    return row ? toAgent(row) : null;
  }

  /** One version of an agent, e.g. the one a conversation is pinned to. */
  version(versionId: string): AgentVersion | null {
    const r = this.sqlite.prepare("SELECT * FROM agent_versions WHERE id = ?").get(versionId) as
      | {
          id: string;
          version: number;
          template_version: number;
          model: string;
          effort: string;
          permissions_json: string;
          persona_hint: string | null;
          created_at: string;
        }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      version: r.version,
      templateVersion: r.template_version,
      model: r.model,
      effort: r.effort,
      permissions: JSON.parse(r.permissions_json) as AgentPermissions,
      personaHint: r.persona_hint,
      createdAt: r.created_at,
    };
  }

  forProject(slug: string): Agent | null {
    const row = this.sqlite.prepare(`${AGENT_SELECT} WHERE a.project_slug = ?`).get(slug) as AgentRow | undefined;
    return row ? toAgent(row) : null;
  }

  /** Creates the project's agent, or restores and refreshes it. */
  ensureAgent(slug: string): Agent {
    const project = this.knowledge.listProjects().find((p) => p.slug === slug);
    if (!project) throw new Error(`no project "${slug}"`);
    const ts = this.timestamp();

    this.sqlite.transaction(() => {
      const existing = this.sqlite.prepare("SELECT id FROM agents WHERE project_slug = ?").get(slug);
      if (existing) {
        this.sqlite
          .prepare("UPDATE agents SET name = ?, description = ?, status = 'active', updated_at = ? WHERE project_slug = ?")
          .run(project.name, project.description, ts, slug);
      } else {
        this.sqlite
          .prepare(
            "INSERT INTO agents (id, project_slug, name, description, status, current_version_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', NULL, ?, ?)",
          )
          .run(agentId(slug), slug, project.name, project.description, ts, ts);
      }
      this.syncVersion(slug);
    })();
    return this.forProject(slug)!;
  }

  archive(slug: string): void {
    this.sqlite
      .prepare("UPDATE agents SET status = 'archived', updated_at = ? WHERE project_slug = ? AND status = 'active'")
      .run(this.timestamp(), slug);
  }

  /** Adds a new version when the agent's desired configuration differs from its current one. */
  private syncVersion(slug: string): void {
    const desired = this.desiredConfig(slug);
    const hash = configHash(desired);
    const agent = this.sqlite
      .prepare(
        `SELECT a.id, v.config_hash, v.version FROM agents a
           LEFT JOIN agent_versions v ON v.id = a.current_version_id
          WHERE a.project_slug = ?`,
      )
      .get(slug) as { id: string; config_hash: string | null; version: number | null } | undefined;
    if (!agent || agent.config_hash === hash) return;

    const versionId = `agv_${randomUUID()}`;
    const ts = this.timestamp();
    this.sqlite.transaction(() => {
      this.sqlite
        .prepare(
          `INSERT INTO agent_versions (id, agent_id, version, template_version, model, effort, permissions_json, persona_hint, config_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          versionId,
          agent.id,
          (agent.version ?? 0) + 1,
          desired.templateVersion,
          desired.model,
          desired.effort,
          JSON.stringify(desired.permissions),
          desired.personaHint,
          hash,
          ts,
        );
      this.sqlite.prepare("UPDATE agents SET current_version_id = ?, updated_at = ? WHERE id = ?").run(versionId, ts, agent.id);
    })();
  }

  private desiredConfig(slug: string): AgentDefaults & { personaHint: string | null } {
    const personaHint = this.knowledge.open(slug)?.context().hints.persona ?? null;
    return { ...this.defaults, personaHint };
  }

  private timestamp(): string {
    return this.now().toISOString();
  }
}

/** v0 has one agent per project, so the project decides the agent's id. */
export function agentId(slug: string): string {
  return `ag_${slug}`;
}

function configHash(config: AgentDefaults & { personaHint: string | null }): string {
  return `sha256:${createHash("sha256").update(canonicalJson(config)).digest("hex")}`;
}

function toAgent(r: AgentRow): Agent {
  return {
    id: r.id,
    projectSlug: r.project_slug,
    name: r.name,
    description: r.description,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    current: {
      id: r.v_id,
      version: r.v_version,
      templateVersion: r.v_template_version,
      model: r.v_model,
      effort: r.v_effort,
      permissions: JSON.parse(r.v_permissions_json) as AgentPermissions,
      personaHint: r.v_persona_hint,
      createdAt: r.v_created_at,
    },
  };
}
