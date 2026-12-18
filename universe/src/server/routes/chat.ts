// POST /api/chat: ask an agent. Streams the answer as an AI SDK UI message stream.
// GET  /api/conversations?agentId=…  and  /api/conversations/:id: reopen a conversation.
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { ConversationStore } from "../../agents/conversations.js";
import { ChatError, MAX_QUESTION_CHARS, type AgentEngine } from "../../agents/engine.js";

const ChatBody = z.object({
  agentId: z.string().min(1).max(200),
  conversationId: z.string().min(1).max(200).optional(),
  question: z.string().min(1).max(MAX_QUESTION_CHARS),
});

export function chatRoutes({ engine }: { engine: AgentEngine }): Hono {
  const app = new Hono();

  app.post("/", bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "the request is too large" }, 413) }), async (c) => {
    const parsed = ChatBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "send {agentId, conversationId?, question}", details: parsed.error.issues.map((i) => i.message) }, 400);
    }
    try {
      return await engine.chat({ ...parsed.data, user: null, signal: c.req.raw.signal });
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
    return c.json({ conversations: conversations.list(agentId) });
  });

  app.get("/:id", (c) => {
    const conversation = conversations.get(c.req.param("id"));
    if (!conversation) return c.json({ error: "no such conversation" }, 404);
    return c.json({ conversation, messages: conversations.messages(conversation.id) });
  });

  return app;
}
