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
  /** Who may see and continue it: an opaque id, see server/owner.ts. */
  owner: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Feedback {
  rating: 1 | -1;
  comment: string | null;
}

/** One answer in the question log, as /api/export/questions sends it. */
export interface LoggedRun {
  runId: string;
  createdAt: string;
  conversationId: string;
  agentId: string;
  agentVersion: number | null;
  project: string | null;
  snapshotId: string;
  hubCommit: string | null;
  provider: string;
  model: string;
  status: string;
  steps: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  latencyMs: number | null;
  error: string | null;
  question: string | null;
  answer: string | null;
  toolCalls: { tool: string; input: unknown; refs: string[]; durationMs: number; ok: boolean }[];
  citations: { raw: string; kind: string; verified: boolean; reason: string | null }[];
  feedback: Feedback | null;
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
const MAX_COMMENT = 2000;

interface ConversationRow {
  id: string;
  agent_id: string;
  agent_version_id: string;
  title: string;
  owner: string | null;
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

  /**
   * With logging off, the question log keeps no content: tool inputs and
   * references and feedback comments aren't stored, and the export is off.
   * Conversations are still kept, so people can reopen and continue them.
   */
  constructor(
    db: Db,
    private readonly options: { logging: boolean; now?: () => Date } = { logging: true },
  ) {
    this.sqlite = db.$client;
  }

  get logging(): boolean {
    return this.options.logging;
  }

  create(c: { agentId: string; agentVersionId: string; title: string; user: string | null; owner: string | null }): Conversation {
    const id = `conv_${randomUUID()}`;
    const ts = this.timestamp();
    this.sqlite
      .prepare(
        `INSERT INTO conversations (id, agent_id, agent_version_id, title, user, owner, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, c.agentId, c.agentVersionId, c.title, c.user, c.owner, ts, ts);
    return { id, agentId: c.agentId, agentVersionId: c.agentVersionId, title: c.title, owner: c.owner, createdAt: ts, updatedAt: ts };
  }

  get(id: string): Conversation | null {
    const row = this.sqlite.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as ConversationRow | undefined;
    return row ? toConversation(row) : null;
  }

  /** The owner's conversations with an agent, most recent first. */
  list(agentId: string, owner: string, limit = 50): Conversation[] {
    const rows = this.sqlite
      .prepare("SELECT * FROM conversations WHERE agent_id = ? AND owner = ? ORDER BY updated_at DESC LIMIT ?")
      .all(agentId, owner, limit) as ConversationRow[];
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
    const logging = this.options.logging;
    this.sqlite
      .prepare("INSERT INTO tool_calls (id, run_id, tool, input_json, refs_json, duration_ms, ok) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(
        `tc_${randomUUID()}`,
        runId,
        c.tool,
        logging ? (JSON.stringify(c.input) ?? "null").slice(0, MAX_LOGGED_INPUT) : "null",
        logging ? JSON.stringify(c.refs) : "[]",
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

  /** The conversation a message belongs to, and the message's role; null if there's no such message. */
  messageInfo(messageId: string): { conversationId: string; role: "user" | "assistant" } | null {
    const row = this.sqlite.prepare("SELECT conversation_id, role FROM messages WHERE id = ?").get(messageId) as
      | { conversation_id: string; role: "user" | "assistant" }
      | undefined;
    return row ? { conversationId: row.conversation_id, role: row.role } : null;
  }

  /** Rates an answer; a rating of 0 takes the feedback back. */
  setFeedback(messageId: string, rating: 1 | -1 | 0, comment: string | null): void {
    if (rating === 0) {
      this.sqlite.prepare("DELETE FROM feedback WHERE message_id = ?").run(messageId);
      return;
    }
    const kept = this.options.logging && comment?.trim() ? comment.trim().slice(0, MAX_COMMENT) : null;
    this.sqlite
      .prepare(
        `INSERT INTO feedback (message_id, rating, comment, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (message_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment, created_at = excluded.created_at`,
      )
      .run(messageId, rating, kept, this.timestamp());
  }

  /** Feedback on a conversation's answers, by message id. */
  feedback(conversationId: string): Record<string, Feedback> {
    const rows = this.sqlite
      .prepare(
        `SELECT f.message_id, f.rating, f.comment FROM feedback f JOIN messages m ON m.id = f.message_id
         WHERE m.conversation_id = ?`,
      )
      .all(conversationId) as { message_id: string; rating: 1 | -1; comment: string | null }[];
    return Object.fromEntries(rows.map((r) => [r.message_id, { rating: r.rating, comment: r.comment }]));
  }

  /** The question log between two times (ISO strings, `to` excluded), oldest first. */
  *exportRuns(range: { from?: string | undefined; to?: string | undefined } = {}): Generator<LoggedRun> {
    const runs = this.sqlite
      .prepare(
        `SELECT r.*, c.agent_id, av.version AS agent_version, s.project_slug, s.hub_commit
         FROM runs r
         JOIN conversations c ON c.id = r.conversation_id
         LEFT JOIN agent_versions av ON av.id = r.agent_version_id
         LEFT JOIN snapshots s ON s.id = r.snapshot_id
         WHERE r.created_at >= ? AND r.created_at < ?
         ORDER BY r.created_at, r.id`,
      )
      .iterate(range.from ?? "", range.to ?? "\uffff") as IterableIterator<RunRow>;
    const question = this.sqlite.prepare(
      `SELECT content_json FROM messages WHERE conversation_id = ? AND role = 'user' AND created_at <= ?
       ORDER BY position DESC LIMIT 1`,
    );
    const answer = this.sqlite.prepare("SELECT content_json FROM messages WHERE id = ?");
    const toolCalls = this.sqlite.prepare("SELECT tool, input_json, refs_json, duration_ms, ok FROM tool_calls WHERE run_id = ?");
    const citations = this.sqlite.prepare("SELECT raw, kind, verified, reason FROM citations WHERE run_id = ?");
    const feedback = this.sqlite.prepare("SELECT rating, comment FROM feedback WHERE message_id = ?");

    for (const r of runs) {
      const q = question.get(r.conversation_id, r.created_at) as { content_json: string } | undefined;
      const a = r.message_id ? (answer.get(r.message_id) as { content_json: string } | undefined) : undefined;
      const f = r.message_id ? (feedback.get(r.message_id) as Feedback | undefined) : undefined;
      yield {
        runId: r.id,
        createdAt: r.created_at,
        conversationId: r.conversation_id,
        agentId: r.agent_id,
        agentVersion: r.agent_version,
        project: r.project_slug,
        snapshotId: r.snapshot_id,
        hubCommit: r.hub_commit,
        provider: r.provider,
        model: r.model,
        status: r.status,
        steps: r.steps,
        inputTokens: r.input_tokens,
        outputTokens: r.output_tokens,
        cacheReadTokens: r.cache_read_tokens,
        latencyMs: r.latency_ms,
        error: r.error,
        question: q ? textOfMessage(q.content_json) : null,
        answer: a ? textOfMessage(a.content_json) : null,
        toolCalls: (toolCalls.all(r.id) as ToolCallRow[]).map((t) => ({
          tool: t.tool,
          input: JSON.parse(t.input_json) as unknown,
          refs: JSON.parse(t.refs_json) as string[],
          durationMs: t.duration_ms,
          ok: t.ok === 1,
        })),
        citations: (citations.all(r.id) as CitationRow[]).map((c) => ({
          raw: c.raw,
          kind: c.kind,
          verified: c.verified === 1,
          reason: c.reason,
        })),
        feedback: f ? { rating: f.rating, comment: f.comment } : null,
      };
    }
  }

  private timestamp(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
}

function toConversation(r: ConversationRow): Conversation {
  return {
    id: r.id,
    agentId: r.agent_id,
    agentVersionId: r.agent_version_id,
    title: r.title,
    owner: r.owner,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface RunRow {
  id: string;
  conversation_id: string;
  message_id: string | null;
  snapshot_id: string;
  provider: string;
  model: string;
  status: string;
  steps: number;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  latency_ms: number | null;
  error: string | null;
  created_at: string;
  agent_id: string;
  agent_version: number | null;
  project_slug: string | null;
  hub_commit: string | null;
}

interface ToolCallRow {
  tool: string;
  input_json: string;
  refs_json: string;
  duration_ms: number;
  ok: number;
}

interface CitationRow {
  raw: string;
  kind: string;
  verified: number;
  reason: string | null;
}

function textOfMessage(contentJson: string): string {
  const message = JSON.parse(contentJson) as UIMessage;
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
}
