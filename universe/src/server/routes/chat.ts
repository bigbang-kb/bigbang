// POST /api/chat: ask an agent. Streams the answer as an AI SDK UI message stream.
// GET  /api/conversations?agentId=…  and  /api/conversations/:id: the caller's history.
// POST /api/feedback: thumbs up or down on an answer.
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { Conversation, ConversationStore } from "../../agents/conversations.js";
import { ChatError, MAX_QUESTION_CHARS, type AgentEngine } from "../../agents/engine.js";
import type { ConversationDetailDto, ConversationDto, ConversationListDto } from "../../shared/api.js";
import { existingOwner, ownerOf } from "../owner.js";

const ChatBody = z.object({
  agentId: z.string().min(1).max(200),
  conversationId: z.string().min(1).max(200).optional(),
  question: z.string().min(1).max(MAX_QUESTION_CHARS),
});

const FeedbackBody = z.object({
  messageId: z.string().min(1).max(200),
  rating: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  comment: z.string().max(2000).optional(),
});

const smallBody = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "the request is too large" }, 413) });

export function chatRoutes({ engine }: { engine: AgentEngine }): Hono {
  const app = new Hono();

  app.post("/", smallBody, async (c) => {
    const parsed = ChatBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "send {agentId, conversationId?, question}", details: parsed.error.issues.map((i) => i.message) }, 400);
    }
    try {
      const answer = await engine.chat({ ...parsed.data, user: null, owner: ownerOf(c), signal: c.req.raw.signal });
      // Through the context, so the owner cookie set above goes out too.
      return c.body(answer.body ?? "", 200, Object.fromEntries(answer.headers));
    } catch (err) {
      if (err instanceof ChatError) return c.json({ error: err.message }, err.status);
      throw err;
    }
  });

  return app;
}

export function conversationRoutes({ conversations }: { conversations: ConversationStore }): Hono {
  const app = new Hono();

  app.get("/", (c) => {
    const agentId = c.req.query("agentId");
    if (!agentId) return c.json({ error: "agentId is required" }, 400);
    const owner = existingOwner(c);
    const body: ConversationListDto = { conversations: owner ? conversations.list(agentId, owner).map(toDto) : [] };
    return c.json(body);
  });

  app.get("/:id", (c) => {
    const conversation = conversations.get(c.req.param("id"));
    if (!conversation || !conversation.owner || conversation.owner !== existingOwner(c)) {
      return c.json({ error: "no such conversation" }, 404);
    }
    const body: ConversationDetailDto = {
      conversation: toDto(conversation),
      messages: conversations.messages(conversation.id),
      feedback: conversations.feedback(conversation.id),
    };
    return c.json(body);
  });

  return app;
}

export function feedbackRoutes({ conversations }: { conversations: ConversationStore }): Hono {
  const app = new Hono();

  app.post("/", smallBody, async (c) => {
    const parsed = FeedbackBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "send {messageId, rating: 1 | -1 | 0, comment?}" }, 400);
    const { messageId, rating, comment } = parsed.data;

    const message = conversations.messageInfo(messageId);
    const conversation = message ? conversations.get(message.conversationId) : null;
    if (!message || message.role !== "assistant" || !conversation?.owner || conversation.owner !== existingOwner(c)) {
      return c.json({ error: "no such answer" }, 404);
    }
    conversations.setFeedback(messageId, rating, comment ?? null);
    return c.json({ ok: true });
  });

  return app;
}

function toDto(c: Conversation): ConversationDto {
  return { id: c.id, agentId: c.agentId, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt };
}
