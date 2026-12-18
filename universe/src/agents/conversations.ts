// Storage for conversations and what each agent run did: messages, runs,
// tool calls, evidence and citations.
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { UIMessage } from "ai";
import type { Db } from "../db/client.js";
import type { Evidence } from "./evidence.js";

export interface Conversation {
  id: string;
  agentId: string;
  agentVersionId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type RunStatus = "ok" | "error" | "aborted" | "limit";

export interface RunFinish {
  status: RunStatus;
  steps: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  latencyMs: number;
  error: string | null;
  messageId: string | null;
}

/** Keeps the run log small; inputs are the model's tool arguments. */
const MAX_LOGGED_INPUT = 2000;

interface ConversationRow {
  id: string;
  agent_id: string;
  agent_version_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface EvidenceRow {
  kind: "kb" | "src";
  path: string;
  section_slug: string | null;
  source_id: string | null;
  revision: string | null;
  line_start: number | null;
  line_end: number | null;
}

export class ConversationStore {
  private readonly sqlite: Database.Database;

  constructor(
    db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.sqlite = db.$client;
  }

  create(agentId: string, agentVersionId: string, title: string, user: string | null): Conversation {
    const id = `conv_${randomUUID()}`;
    const ts = this.timestamp();
    this.sqlite
      .prepare(
        "INSERT INTO conversations (id, agent_id, agent_version_id, title, user, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(id, agentId, agentVersionId, title, user, ts, ts);
    return { id, agentId, agentVersionId, title, createdAt: ts, updatedAt: ts };
  }

  get(id: string): Conversation | null {
    const row = this.sqlite.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as ConversationRow | undefined;
    return row ? toConversation(row) : null;
  }

  list(agentId: string, limit = 50): Conversation[] {
    const rows = this.sqlite
      .prepare("SELECT * FROM conversations WHERE agent_id = ? ORDER BY updated_at DESC LIMIT ?")
      .all(agentId, limit) as ConversationRow[];
    return rows.map(toConversation);
  }

  messages(conversationId: string): UIMessage[] {
    const rows = this.sqlite
      .prepare("SELECT content_json FROM messages WHERE conversation_id = ? ORDER BY position")
      .all(conversationId) as { content_json: string }[];
    return rows.map((r) => JSON.parse(r.content_json) as UIMessage);
  }

  addMessage(conversationId: string, message: UIMessage): void {
    if (message.role !== "user" && message.role !== "assistant") throw new Error(`can't store a ${message.role} message`);
    const ts = this.timestamp();
    this.sqlite.transaction(() => {
      const { next } = this.sqlite
        .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS next FROM messages WHERE conversation_id = ?")
        .get(conversationId) as { next: number };
      this.sqlite
        .prepare("INSERT INTO messages (id, conversation_id, position, role, content_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(message.id, conversationId, next, message.role, JSON.stringify(message), ts);
      this.sqlite.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(ts, conversationId);
    })();
  }

  evidence(conversationId: string): Evidence[] {
    const rows = this.sqlite
      .prepare(
        "SELECT kind, path, section_slug, source_id, revision, line_start, line_end FROM evidence WHERE conversation_id = ?",
      )
      .all(conversationId) as EvidenceRow[];
    return rows.map((r) =>
      r.kind === "kb"
        ? { kind: "kb", path: r.path, section: r.section_slug }
        : { kind: "src", sourceId: r.source_id!, path: r.path, revision: r.revision, lineStart: r.line_start, lineEnd: r.line_end },
    );
  }

  startRun(run: { conversationId: string; agentVersionId: string; snapshotId: string; provider: string; model: string }): string {
    const id = `run_${randomUUID()}`;
    this.sqlite
      .prepare(
        `INSERT INTO runs (id, conversation_id, agent_version_id, snapshot_id, provider, model, status, steps, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'running', 0, ?)`,
      )
      .run(id, run.conversationId, run.agentVersionId, run.snapshotId, run.provider, run.model, this.timestamp());
    return id;
  }

  finishRun(runId: string, f: RunFinish): void {
    this.sqlite
      .prepare(
        `UPDATE runs SET status = ?, steps = ?, input_tokens = ?, output_tokens = ?, cache_read_tokens = ?, latency_ms = ?,
           error = ?, message_id = ? WHERE id = ?`,
      )
      .run(f.status, f.steps, f.inputTokens, f.outputTokens, f.cacheReadTokens, f.latencyMs, f.error, f.messageId, runId);
  }

  addEvidence(conversationId: string, runId: string, items: Evidence[]): void {
    const insert = this.sqlite.prepare(
      `INSERT INTO evidence (conversation_id, run_id, kind, path, section_slug, source_id, revision, line_start, line_end)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.sqlite.transaction(() => {
      for (const e of items) {
        if (e.kind === "kb") insert.run(conversationId, runId, "kb", e.path, e.section, null, null, null, null);
        else insert.run(conversationId, runId, "src", e.path, null, e.sourceId, e.revision, e.lineStart, e.lineEnd);
      }
    })();
  }

  addToolCall(runId: string, c: { tool: string; input: unknown; refs: string[]; durationMs: number; ok: boolean }): void {
    this.sqlite
      .prepare("INSERT INTO tool_calls (id, run_id, tool, input_json, refs_json, duration_ms, ok) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(
        `tc_${randomUUID()}`,
        runId,
        c.tool,
        JSON.stringify(c.input).slice(0, MAX_LOGGED_INPUT),
        JSON.stringify(c.refs),
        c.durationMs,
        c.ok ? 1 : 0,
      );
  }

  addCitations(runId: string, citations: { raw: string; kind: "kb" | "src"; verified: boolean; reason: string | null }[]): void {
    const insert = this.sqlite.prepare("INSERT INTO citations (run_id, raw, kind, verified, reason) VALUES (?, ?, ?, ?, ?)");
    this.sqlite.transaction(() => {
      for (const c of citations) insert.run(runId, c.raw, c.kind, c.verified ? 1 : 0, c.reason);
    })();
  }

  private timestamp(): string {
    return this.now().toISOString();
  }
}

function toConversation(r: ConversationRow): Conversation {
  return {
    id: r.id,
    agentId: r.agent_id,
    agentVersionId: r.agent_version_id,
    title: r.title,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}
