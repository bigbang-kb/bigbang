// The Agent Engine: runs an agent for one question and streams the answer.
//
// A run is pinned twice:
// - to the agent version its conversation started with (template, model,
//   permissions, persona), so a conversation behaves the same throughout;
// - to the project's snapshot when the run starts, so a republish mid-run
//   never mixes old and new knowledge.
//
// The answer streams as an AI SDK UI message stream. When it ends, its
// citations are checked against the conversation's evidence and sent as a
// final "data-citations" part; the run, its tool calls, evidence and
// citations are stored.
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  isStepCount,
  streamText,
  type UIMessage,
} from "ai";
import { sourceFileUrl } from "../knowledge/source-urls.js";
import { sourcesOf, type SourceReader } from "../knowledge/sources.js";
import type { ProjectKnowledge, KnowledgeStore } from "../knowledge/store.js";
import type { ChatDataParts, CitationDto, MessageMetadataDto } from "../shared/api.js";
import { parseCitations, verifyCitation, type SnapshotFacts } from "./citations.js";
import type { ConversationStore, RunStatus } from "./conversations.js";
import { EvidenceRecord, type Evidence } from "./evidence.js";
import type { Agent, AgentManager, AgentVersion } from "./manager.js";
import type { ModelResolver } from "./model.js";
import { renderSystemPrompt } from "./templates/knowledge-agent.js";
import { createTools } from "./tools.js";

export const MAX_QUESTION_CHARS = 8000;
const MAX_OUTPUT_TOKENS = 8000;
const TITLE_CHARS = 80;

export interface EngineLimits {
  maxSteps: number;
  requestTimeoutMs: number;
}

export type CitationResult = CitationDto;
export type MessageMetadata = MessageMetadataDto;
export type ChatMessage = UIMessage<MessageMetadata, ChatDataParts>;

export interface ChatRequest {
  agentId: string;
  conversationId?: string | undefined;
  question: string;
  /** Who is asking, from a trusted proxy; null otherwise. */
  user: string | null;
  /** Who may see and continue the conversation (see server/owner.ts). */
  owner: string;
  /** Aborts when the client disconnects or presses Stop. */
  signal: AbortSignal;
}

export class ChatError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 503,
    message: string,
  ) {
    super(message);
  }
}

export class AgentEngine {
  constructor(
    private readonly deps: {
      agents: AgentManager;
      knowledge: KnowledgeStore;
      conversations: ConversationStore;
      resolveModel: ModelResolver;
      limits: EngineLimits;
      /** Null when agents may not read source code. */
      sources?: SourceReader | null;
      logError?: (err: unknown) => void;
    },
  ) {}

  async chat(req: ChatRequest): Promise<Response> {
    const { agents, knowledge, conversations, limits } = this.deps;
    const question = req.question.trim();
    if (!question) throw new ChatError(400, "the question is empty");
    if (question.length > MAX_QUESTION_CHARS) throw new ChatError(400, `questions are limited to ${MAX_QUESTION_CHARS} characters`);

    const agent = agents.get(req.agentId);
    if (!agent) throw new ChatError(404, "no such agent");
    if (agent.status !== "active") throw new ChatError(409, "this agent was archived; its conversations can still be read");

    let conversation = req.conversationId ? conversations.get(req.conversationId) : null;
    // Someone else's conversation is reported as missing, not as forbidden.
    if (req.conversationId && (!conversation || conversation.agentId !== agent.id || conversation.owner !== req.owner)) {
      throw new ChatError(404, "no such conversation");
    }
    const version = agents.version(conversation?.agentVersionId ?? agent.current.id);
    if (!version) throw new ChatError(404, "this conversation's agent version is gone");

    // Fixed for the whole run.
    const kb = knowledge.open(agent.projectSlug);
    if (!kb) throw new ChatError(409, "this agent's knowledge isn't available");

    const resolved = await this.deps.resolveModel({ spec: version.model, effort: effortOf(version) }).catch((err: unknown) => {
      this.deps.logError?.(err);
      throw new ChatError(503, `the model "${version.model}" isn't available: ${err instanceof Error ? err.message : String(err)}`);
    });

    conversation ??= conversations.create({
      agentId: agent.id,
      agentVersionId: version.id,
      title: titleOf(question),
      user: req.user,
      owner: req.owner,
    });
    const conversationId = conversation.id;
    const userMessage: ChatMessage = {
      id: `msg_${generateId()}`,
      role: "user",
      parts: [{ type: "text", text: question }],
      metadata: { conversationId, createdAt: new Date().toISOString() },
    };
    const history = conversations.messages(conversationId) as ChatMessage[];
    conversations.addMessage(conversationId, userMessage);

    const runId = conversations.startRun({
      conversationId,
      agentVersionId: version.id,
      snapshotId: kb.snapshotId,
      provider: resolved.provider,
      model: resolved.modelId,
    });
    const started = performance.now();

    const facts = snapshotFacts(kb);
    const evidence = new EvidenceRecord(conversations.evidence(conversationId));
    const readsSources = canReadSources(version, this.deps.sources ?? null);
    const sourceRefs = new Map(sourcesOf(kb.context()).map((s) => [s.id, s]));
    const tools = createTools({
      kb,
      sourceRevisions: facts.sources,
      recorder: {
        evidence: (items: Evidence[]) => {
          evidence.add(...items);
          conversations.addEvidence(conversationId, runId, items);
        },
        call: (entry) => conversations.addToolCall(runId, entry),
      },
      ...(readsSources
        ? { readSource: (id: string, request: { path: string; startLine?: number; endLine?: number }) => this.deps.sources!.read(sourceRefs.get(id)!, request) }
        : {}),
    });

    const timeout = AbortSignal.timeout(limits.requestTimeoutMs);
    const abortSignal = AbortSignal.any([req.signal, timeout]);
    const assistantId = `msg_${generateId()}`;

    const result = streamText({
      model: resolved.model,
      system: systemPrompt(agent, version, kb, readsSources),
      messages: await convertToModelMessages([...history, userMessage]),
      tools,
      stopWhen: isStepCount(limits.maxSteps),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      abortSignal,
      providerOptions: resolved.providerOptions,
    });

    let finished = false;
    const finish = (status: RunStatus, error: string | null, usage?: Usage, steps = 0) => {
      if (finished) return;
      finished = true;
      conversations.finishRun(runId, {
        status,
        steps,
        inputTokens: usage?.inputTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
        cacheReadTokens: usage?.cacheReadTokens ?? null,
        latencyMs: Math.round(performance.now() - started),
        error,
        messageId: assistantId,
      });
    };

    const stream = createUIMessageStream<ChatMessage>({
      originalMessages: [...history, userMessage],
      generateId: () => assistantId,
      execute: async ({ writer }) => {
        writer.merge(
          result.toUIMessageStream<ChatMessage>({
            sendReasoning: false,
            messageMetadata: ({ part }) =>
              part.type === "start"
                ? { conversationId, runId, model: version.model, createdAt: new Date().toISOString() }
                : undefined,
            onError: (err) => {
              this.deps.logError?.(err);
              return friendlyError(err, abortSignal, timeout);
            },
          }),
        );

        try {
          const steps = await result.steps;
          const usage = await result.totalUsage;
          const answer = steps.map((s) => s.text).join("\n\n");
          const checked = checkCitations(answer, evidence, facts, (id, path, lines) => {
            const s = sourceRefs.get(id);
            return s ? sourceFileUrl(s.from, s.revision, path, lines) : null;
          });
          conversations.addCitations(
            runId,
            checked.map((c) => ({ raw: c.raw, kind: c.kind, verified: c.verified, reason: c.reason ?? null })),
          );
          writer.write({ type: "data-citations", data: checked });

          const last = steps.at(-1);
          const hitLimit = steps.length >= limits.maxSteps && last?.finishReason === "tool-calls";
          finish(hitLimit ? "limit" : "ok", null, usageOf(usage), steps.length);
        } catch (err) {
          finish(abortSignal.aborted ? "aborted" : "error", errorText(err));
        }
      },
      onError: (err) => friendlyError(err, abortSignal, timeout),
      onFinish: ({ responseMessage, isAborted }) => {
        if (isAborted) finish("aborted", null);
        // The answer is kept even when it was stopped part-way.
        if (responseMessage.parts.length > 0) {
          try {
            conversations.addMessage(conversationId, { ...responseMessage, id: assistantId });
          } catch (err) {
            this.deps.logError?.(err);
          }
        }
      },
    });

    return createUIMessageStreamResponse({ stream });
  }
}

interface Usage {
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
}

function usageOf(u: {
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  inputTokenDetails?: { cacheReadTokens?: number | undefined };
}): Usage {
  return {
    inputTokens: u.inputTokens ?? null,
    outputTokens: u.outputTokens ?? null,
    cacheReadTokens: u.inputTokenDetails?.cacheReadTokens ?? null,
  };
}

function effortOf(version: AgentVersion): "low" | "medium" | "high" | "xhigh" | "max" {
  const e = version.effort;
  return e === "low" || e === "high" || e === "xhigh" || e === "max" ? e : "medium";
}

/**
 * Whether this agent version reads source code: its permissions allow it,
 * universe has a source reader, and its template (v3 on) offers the tool.
 * Older versions keep behaving as they did.
 */
function canReadSources(version: AgentVersion, sources: SourceReader | null): boolean {
  return sources !== null && version.permissions.readSources && version.templateVersion >= 3;
}

function systemPrompt(agent: Agent, version: AgentVersion, kb: ProjectKnowledge, readsSources: boolean): string {
  const ctx = kb.context();
  return renderSystemPrompt({
    name: ctx.name,
    about: aboutForPrompt(ctx.about ?? ctx.description ?? agent.description),
    personaHint: version.personaHint,
    generated: ctx.freshness.generated,
    sources: ctx.freshness.sources.map((s) => ({ id: s.id, revision: s.revision })),
    pages: kb.listPages().map((p) => ({ path: p.path, title: p.title, summary: p.summary })),
    canReadSources: readsSources,
  });
}

/** The project skill links pages as ../../knowledgebase/<page>; the agent knows them by <page>. */
export function aboutForPrompt(about: string): string {
  return about.replace(/\]\((?:\.\.\/)+knowledgebase\//g, "](");
}

function snapshotFacts(kb: ProjectKnowledge): SnapshotFacts {
  return {
    pages: new Set(kb.listPages().map((p) => p.path)),
    sources: new Map(kb.context().freshness.sources.map((s) => [s.id, s.revision])),
  };
}

/** Each distinct citation in the answer, checked against the evidence. */
export function checkCitations(
  answer: string,
  evidence: EvidenceRecord,
  facts: SnapshotFacts,
  urlFor: (sourceId: string, path: string, lines: { start: number | null; end: number | null }) => string | null = () => null,
): CitationResult[] {
  const seen = new Set<string>();
  const results: CitationResult[] = [];
  for (const c of parseCitations(answer, new Set(facts.sources.keys()))) {
    if (seen.has(c.raw)) continue;
    seen.add(c.raw);
    const v = verifyCitation(c, evidence, facts);
    results.push({
      raw: c.raw,
      kind: c.kind,
      verified: v.verified,
      ...(v.verified ? {} : { reason: v.reason }),
      ...(c.kind === "kb"
        ? { page: { path: c.path, section: c.section } }
        : {
            source: {
              id: c.sourceId,
              path: c.path,
              lineStart: c.lineStart,
              lineEnd: c.lineEnd,
              url: urlFor(c.sourceId, c.path, { start: c.lineStart, end: c.lineEnd }),
            },
          }),
    });
  }
  return results;
}

function titleOf(question: string): string {
  const oneLine = question.replace(/\s+/g, " ").trim();
  return oneLine.length > TITLE_CHARS ? `${oneLine.slice(0, TITLE_CHARS - 1)}…` : oneLine;
}

function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 500);
}

/** What the person sees when a run fails. Provider details stay in the log. */
function friendlyError(err: unknown, signal: AbortSignal, timeout: AbortSignal): string {
  if (timeout.aborted) return "The answer took too long and was stopped. Try a narrower question.";
  if (signal.aborted) return "Stopped.";
  const status = (err as { statusCode?: number } | null)?.statusCode;
  if (status === 401 || status === 403) return "Universe couldn't sign in to the model provider. Ask whoever runs universe to check its API key.";
  if (status === 429) return "The model provider is busy or over its limit. Try again in a minute.";
  return "Something went wrong while answering. Try again; if it keeps happening, ask whoever runs universe to check its log.";
}
