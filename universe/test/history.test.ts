// Conversation history, feedback, the question log export and the logging switch.
import { afterEach, describe, expect, it } from "vitest";
import { createUniverse, type Universe } from "../src/universe.js";
import { samplePublication, testConfig } from "./helpers.js";
import { readChunks, resolverFor, scriptedModel, type ScriptStep } from "./scripted-model.js";

const ME = { cookie: "universe_owner=own_00000000-0000-4000-8000-00000000000a" };
const SOMEONE_ELSE = { cookie: "universe_owner=own_00000000-0000-4000-8000-00000000000b" };
const TOKEN = "a-publish-token-of-enough-length";

const ANSWER: ScriptStep[] = [
  { tools: [{ name: "read_page", input: { path: "glossary.md" } }] },
  { text: "Terms are in the glossary [kb:glossary.md]." },
];

let universe: Universe;
afterEach(() => universe?.close());

function setup(env: Record<string, string> = {}, now?: () => Date) {
  universe = createUniverse(testConfig(env), {
    version: "test",
    databaseFile: ":memory:",
    resolveModel: resolverFor(scriptedModel(ANSWER, { repeatLast: true })),
    logError: () => {},
    ...(now ? { now } : {}),
  });
  universe.registry.publish(samplePublication(), "local");
}

function request(path: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) {
  return universe.app.request(`http://127.0.0.1:4100${path}`, {
    method: init.method ?? "GET",
    headers: { "content-type": "application/json", ...init.headers },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
}

/** Asks a question and returns the answer's conversation and message ids. */
async function ask(question: string, headers: Record<string, string> = ME, conversationId?: string) {
  const res = await request("/api/chat", { method: "POST", headers, body: { agentId: "ag_sample", question, conversationId } });
  expect(res.status).toBe(200);
  const chunks = await readChunks(res);
  const start = chunks.find((c) => c.type === "start") as { messageId: string; messageMetadata: Record<string, string> };
  return { conversationId: start.messageMetadata.conversationId!, messageId: start.messageId, metadata: start.messageMetadata, res };
}

describe("conversation history", () => {
  it("gives a new browser an owner cookie", async () => {
    setup();
    const { res } = await ask("Hi?", {});
    expect(res.headers.get("set-cookie")).toMatch(/^universe_owner=own_[0-9a-f-]{36};.*HttpOnly.*SameSite=Lax/i);
    // A browser that already has one keeps it.
    expect((await ask("Hi?")).res.headers.get("set-cookie")).toBeNull();
  });

  it("lists and reopens only the caller's own conversations", async () => {
    setup();
    const { conversationId, messageId } = await ask("What do the terms mean?");

    const mine = (await (await request("/api/conversations?agentId=ag_sample", { headers: ME })).json()) as {
      conversations: { id: string; title: string }[];
    };
    expect(mine.conversations).toEqual([expect.objectContaining({ id: conversationId, title: "What do the terms mean?" })]);
    expect(JSON.stringify(mine)).not.toContain("own_");

    const opened = (await (await request(`/api/conversations/${conversationId}`, { headers: ME })).json()) as {
      messages: { id: string; role: string }[];
    };
    // The answer is stored under the id the stream announced, so feedback can refer to it.
    expect(opened.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(opened.messages[1]!.id).toBe(messageId);

    const theirs = (await (await request("/api/conversations?agentId=ag_sample", { headers: SOMEONE_ELSE })).json()) as {
      conversations: unknown[];
    };
    expect(theirs.conversations).toEqual([]);
    expect((await request(`/api/conversations/${conversationId}`, { headers: SOMEONE_ELSE })).status).toBe(404);
    expect((await request(`/api/conversations/${conversationId}`)).status).toBe(404);
    expect((await request("/api/conversations?agentId=ag_sample")).status).toBe(200);
  });

  it("lets only the owner continue a conversation", async () => {
    setup();
    const { conversationId } = await ask("First?");
    const res = await request("/api/chat", {
      method: "POST",
      headers: SOMEONE_ELSE,
      body: { agentId: "ag_sample", conversationId, question: "Second?" },
    });
    expect(res.status).toBe(404);
    const again = await ask("Second?", ME, conversationId);
    expect(again.conversationId).toBe(conversationId);
  });

  it("says which model answered", async () => {
    setup();
    expect((await ask("Hi?")).metadata.model).toBe("anthropic:claude-sonnet-5-5");
  });
});

describe("feedback", () => {
  it("records, changes and takes back a rating", async () => {
    setup();
    const { conversationId, messageId } = await ask("Hi?");
    const send = (body: unknown, headers: Record<string, string> = ME) => request("/api/feedback", { method: "POST", headers, body });
    const feedback = async () =>
      ((await (await request(`/api/conversations/${conversationId}`, { headers: ME })).json()) as { feedback: unknown }).feedback;

    expect((await send({ messageId, rating: 1 })).status).toBe(200);
    expect(await feedback()).toEqual({ [messageId]: { rating: 1, comment: null } });

    expect((await send({ messageId, rating: -1, comment: "  It missed the retry rule.  " })).status).toBe(200);
    expect(await feedback()).toEqual({ [messageId]: { rating: -1, comment: "It missed the retry rule." } });

    expect((await send({ messageId, rating: 0 })).status).toBe(200);
    expect(await feedback()).toEqual({});
  });

  it("refuses questions, unknown answers, someone else's answers and bad ratings", async () => {
    setup();
    const { conversationId, messageId } = await ask("Hi?");
    const opened = (await (await request(`/api/conversations/${conversationId}`, { headers: ME })).json()) as {
      messages: { id: string }[];
    };
    const send = (body: unknown, headers: Record<string, string> = ME) => request("/api/feedback", { method: "POST", headers, body });

    expect((await send({ messageId: opened.messages[0]!.id, rating: 1 })).status).toBe(404);
    expect((await send({ messageId: "msg_nope", rating: 1 })).status).toBe(404);
    expect((await send({ messageId, rating: 1 }, SOMEONE_ELSE)).status).toBe(404);
    expect((await send({ messageId, rating: 5 })).status).toBe(400);
    expect((await send({ messageId, rating: 1 }, { ...ME, "sec-fetch-site": "cross-site" })).status).toBe(403);
  });
});

describe("GET /api/export/questions", () => {
  it("exports each answer with its question, tools, citations and feedback", async () => {
    setup();
    const { messageId } = await ask("What do the terms mean?");
    await request("/api/feedback", { method: "POST", headers: ME, body: { messageId, rating: -1, comment: "Too short." } });

    const res = await request("/api/export/questions");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/x-ndjson/);
    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      agentId: "ag_sample",
      agentVersion: 1,
      project: "sample",
      provider: "mock",
      status: "ok",
      question: "What do the terms mean?",
      answer: "Terms are in the glossary [kb:glossary.md].",
      toolCalls: [{ tool: "read_page", input: { path: "glossary.md" }, ok: true }],
      citations: [{ raw: "[kb:glossary.md]", kind: "kb", verified: true, reason: null }],
      feedback: { rating: -1, comment: "Too short." },
    });
  });

  it("exports a time range", async () => {
    let clock = new Date("2026-12-01T10:00:00Z");
    setup({}, () => clock);
    await ask("Early?");
    clock = new Date("2026-12-05T10:00:00Z");
    await ask("Late?");

    const questions = async (query: string) =>
      (await (await request(`/api/export/questions${query}`)).text())
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => (JSON.parse(l) as { question: string }).question);
    expect(await questions("")).toEqual(["Early?", "Late?"]);
    expect(await questions("?from=2026-12-03T00:00:00Z")).toEqual(["Late?"]);
    expect(await questions("?to=2026-12-03T00:00:00Z")).toEqual(["Early?"]);
    expect((await request("/api/export/questions?from=yesterday")).status).toBe(400);
  });

  it("needs the publish token in shared mode", async () => {
    setup({ UNIVERSE_MODE: "shared", UNIVERSE_PUBLISH_TOKEN: TOKEN });
    expect((await request("/api/export/questions")).status).toBe(401);
    expect((await request("/api/export/questions", { headers: { authorization: "Bearer wrong-token-of-some-length" } })).status).toBe(401);
    expect((await request("/api/export/questions", { headers: { authorization: `Bearer ${TOKEN}` } })).status).toBe(200);
  });
});

describe("UNIVERSE_LOGGING=false", () => {
  it("keeps conversations but no tool inputs, feedback comments or export", async () => {
    setup({ UNIVERSE_LOGGING: "false" });
    const { conversationId, messageId } = await ask("What do the terms mean?");
    await request("/api/feedback", { method: "POST", headers: ME, body: { messageId, rating: -1, comment: "Too short." } });

    const calls = universe.db.$client.prepare("SELECT input_json, refs_json FROM tool_calls").all();
    expect(calls).toEqual([{ input_json: "null", refs_json: "[]" }]);
    const feedback = universe.db.$client.prepare("SELECT rating, comment FROM feedback").all();
    expect(feedback).toEqual([{ rating: -1, comment: null }]);
    expect((await request("/api/export/questions")).status).toBe(404);
    // People can still reopen their conversation.
    expect((await request(`/api/conversations/${conversationId}`, { headers: ME })).status).toBe(200);
  });
});
