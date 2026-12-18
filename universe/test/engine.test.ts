// The Agent Engine, driven by a stand-in model through POST /api/chat.
import { afterEach, describe, expect, it } from "vitest";
import { AgentManager, agentDefaults } from "../src/agents/manager.js";
import { createUniverse, type Universe } from "../src/universe.js";
import { renderSystemPrompt } from "../src/agents/templates/knowledge-agent.js";
import { aboutForPrompt } from "../src/agents/engine.js";
import { samplePublication, sampleWithdrawal, testConfig, variant } from "./helpers.js";
import { answerText, readChunks, resolverFor, scriptedModel, type ScriptStep } from "./scripted-model.js";

let universe: Universe;
afterEach(() => universe?.close());

function setup(script: ScriptStep[], env: Record<string, string> = {}, options: { repeatLast?: boolean } = {}) {
  const model = scriptedModel(script, options);
  const resolveModel = resolverFor(model);
  universe = createUniverse(testConfig(env), { version: "test", databaseFile: ":memory:", resolveModel, logError: () => {} });
  universe.registry.publish(samplePublication(), "local");
  return { model, resolveModel };
}

/** The browser asking: conversations belong to its owner cookie. */
const OWNER = "own_00000000-0000-4000-8000-000000000001";
const AS_OWNER = { cookie: `universe_owner=${OWNER}` };

function ask(body: Record<string, unknown>, init: RequestInit = {}) {
  return universe.app.request("http://127.0.0.1:4100/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", ...AS_OWNER },
    body: JSON.stringify({ agentId: "ag_sample", ...body }),
    ...init,
  });
}

function rows<T>(sql: string, ...params: unknown[]): T[] {
  return universe.db.$client.prepare(sql).all(...params) as T[];
}

const CARD_SCRIPT: ScriptStep[] = [
  { tools: [{ name: "search_kb", input: { query: "pipelines artifacts" } }] },
  { tools: [{ name: "read_page", input: { path: "build-and-deploy.md", section: "pipelines" } }] },
  {
    text:
      "Builds run in CI pipelines [kb:build-and-deploy.md#pipelines]. " +
      "The glossary explains terms [kb:glossary.md]. Made up [kb:nowhere.md].",
  },
];

describe("POST /api/chat", () => {
  it("streams an answer, with tool activity and checked citations", async () => {
    setup(CARD_SCRIPT);
    const res = await ask({ question: "How are builds made?" });
    expect(res.status).toBe(200);
    const chunks = await readChunks(res);

    expect(answerText(chunks)).toContain("Builds run in CI pipelines");
    const toolNames = chunks.filter((c) => c.type === "tool-input-available").map((c) => c.toolName);
    expect(toolNames).toEqual(["search_kb", "read_page"]);
    expect(chunks.filter((c) => c.type === "tool-output-available")).toHaveLength(2);

    const citations = chunks.find((c) => c.type === "data-citations")?.data as { raw: string; verified: boolean; reason?: string }[];
    expect(citations.map(({ raw, verified, reason }) => ({ raw, verified, reason }))).toEqual([
      { raw: "[kb:build-and-deploy.md#pipelines]", verified: true, reason: undefined },
      // A real page the agent never read is not verified.
      { raw: "[kb:glossary.md]", verified: false, reason: "not_retrieved" },
      { raw: "[kb:nowhere.md]", verified: false, reason: "unknown_page" },
    ]);
  });

  it("starts a conversation and tells the client its id", async () => {
    setup(CARD_SCRIPT);
    const chunks = await readChunks(await ask({ question: "How are builds made?" }));
    const start = chunks.find((c) => c.type === "start") as { messageMetadata: { conversationId: string } };
    const conversationId = start.messageMetadata.conversationId;
    expect(conversationId).toMatch(/^conv_/);

    const [conversation] = rows<{ title: string; agent_id: string }>("SELECT title, agent_id FROM conversations");
    expect(conversation).toEqual({ title: "How are builds made?", agent_id: "ag_sample" });
    const messages = rows<{ role: string }>("SELECT role FROM messages WHERE conversation_id = ? ORDER BY position", conversationId);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("records the run, its tool calls, evidence and citations", async () => {
    setup(CARD_SCRIPT);
    await readChunks(await ask({ question: "How are builds made?" }));

    const [run] = rows<Record<string, unknown>>("SELECT * FROM runs");
    expect(run).toMatchObject({ status: "ok", steps: 3, provider: "mock", model: "scripted", input_tokens: 300, cache_read_tokens: 120 });
    expect(run!.snapshot_id).toBe(universe.knowledge.open("sample")!.snapshotId);
    expect(rows<{ tool: string; ok: number }>("SELECT tool, ok FROM tool_calls")).toEqual([
      { tool: "search_kb", ok: 1 },
      { tool: "read_page", ok: 1 },
    ]);
    expect(rows("SELECT * FROM evidence WHERE kind = 'kb' AND path = 'build-and-deploy.md' AND section_slug = 'pipelines'")).not.toEqual([]);
    expect(rows<{ verified: number }>("SELECT verified FROM citations").map((c) => c.verified)).toEqual([1, 0, 0]);
  });

  it("continues a conversation with its history and earlier evidence", async () => {
    const { model } = setup([...CARD_SCRIPT, { text: "As I said, pipelines [kb:build-and-deploy.md#pipelines]." }]);
    const first = await readChunks(await ask({ question: "How are builds made?" }));
    const conversationId = (first.find((c) => c.type === "start") as { messageMetadata: { conversationId: string } })
      .messageMetadata.conversationId;

    const second = await readChunks(await ask({ question: "Remind me?", conversationId }));
    const citations = second.find((c) => c.type === "data-citations")?.data as { verified: boolean }[];
    expect(citations[0]!.verified).toBe(true);

    const prompt = JSON.stringify(model.doStreamCalls.at(-1)!.prompt);
    expect(prompt).toContain("How are builds made?");
    expect(prompt).toContain("Remind me?");
    expect(rows("SELECT id FROM conversations")).toHaveLength(1);
  });

  it("keeps a conversation on the agent version it started with", async () => {
    const { resolveModel } = setup([{ text: "One." }, { text: "Two." }, { text: "Three." }], {}, { repeatLast: true });
    const first = await readChunks(await ask({ question: "First?" }));
    const conversationId = (first.find((c) => c.type === "start") as { messageMetadata: { conversationId: string } })
      .messageMetadata.conversationId;

    // The operator switches agents to another model: the agent gets version 2.
    const config = testConfig();
    new AgentManager(universe.db, universe.knowledge, agentDefaults({ ...config, model: "openai:other" })).syncAll();
    expect(universe.agents.get("ag_sample")!.current).toMatchObject({ version: 2, model: "openai:other" });

    await readChunks(await ask({ question: "Second?", conversationId }));
    await readChunks(await ask({ question: "A new conversation?" }));
    expect(resolveModel.requests.map((r) => r.spec)).toEqual([
      "anthropic:claude-sonnet-5-5",
      "anthropic:claude-sonnet-5-5", // the old conversation keeps its version
      "openai:other", // a new one starts on the current version
    ]);
  });

  it("stops at the step limit and says so in the run", async () => {
    setup([{ tools: [{ name: "list_pages", input: {} }] }], { UNIVERSE_MAX_STEPS: "3" }, { repeatLast: true });
    await readChunks(await ask({ question: "Loop forever?" }));
    expect(rows("SELECT status, steps FROM runs")).toEqual([{ status: "limit", steps: 3 }]);
  });

  it("tells the person when the model fails, and logs the run as an error", async () => {
    setup([{ error: Object.assign(new Error("upstream exploded"), { statusCode: 500 }) }]);
    const chunks = await readChunks(await ask({ question: "Hello?" }));
    const error = chunks.find((c) => c.type === "error") as { errorText: string };
    expect(error.errorText).toMatch(/Something went wrong/);
    expect(error.errorText).not.toContain("upstream exploded");
    expect(rows<{ status: string }>("SELECT status FROM runs")[0]!.status).toBe("error");
  });

  it("stops when the person presses Stop, keeping what was written", async () => {
    setup([{ hang: "Partial answer so far." }]);
    const controller = new AbortController();
    const res = await ask({ question: "Long one?" }, { signal: controller.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let seen = "";
    while (!seen.includes("Partial answer")) seen += decoder.decode((await reader.read()).value);
    controller.abort();
    await reader.cancel().catch(() => {});
    await new Promise((r) => setTimeout(r, 50));

    expect(rows<{ status: string }>("SELECT status FROM runs")[0]!.status).toBe("aborted");
  });

  it("refuses bad requests", async () => {
    setup([{ text: "unused" }]);
    expect((await ask({ question: "" })).status).toBe(400);
    expect((await ask({ question: "x".repeat(8001) })).status).toBe(400);
    expect((await ask({ agentId: "ag_nope", question: "Hi?" })).status).toBe(404);
    expect((await ask({ question: "Hi?", conversationId: "conv_nope" })).status).toBe(404);
    expect((await ask({ question: "Hi?" }, { headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" } })).status).toBe(403);
  });

  it("won't continue another agent's conversation", async () => {
    setup([{ text: "One." }], { UNIVERSE_ALLOW_ANY_HUB: "true" });
    universe.registry.publish(variant("other"), "local");
    const first = await readChunks(await ask({ question: "First?" }));
    const conversationId = (first.find((c) => c.type === "start") as { messageMetadata: { conversationId: string } })
      .messageMetadata.conversationId;
    expect((await ask({ agentId: "ag_other", question: "Hi?", conversationId })).status).toBe(404);
  });

  it("refuses new questions to an archived agent", async () => {
    setup([{ text: "unused" }]);
    universe.registry.withdraw(sampleWithdrawal());
    expect((await ask({ question: "Hi?" })).status).toBe(409);
  });

  it("says so when the model can't be loaded", async () => {
    setup([]);
    universe.close();
    universe = createUniverse(testConfig(), {
      version: "test",
      databaseFile: ":memory:",
      logError: () => {},
      resolveModel: async () => {
        throw new Error("set ANTHROPIC_API_KEY");
      },
    });
    universe.registry.publish(samplePublication(), "local");
    const res = await ask({ question: "Hi?" });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toContain("set ANTHROPIC_API_KEY");
  });

  it("gives the model the agent's prompt, with the persona and the page index", async () => {
    const { model } = setup([{ text: "Hi." }]);
    await readChunks(await ask({ question: "Hi?" }));
    const prompt = JSON.stringify(model.doStreamCalls[0]!.prompt);
    expect(prompt).toContain("You are the Sample expert");
    expect(prompt).toContain("The bookshop expert");
    expect(prompt).toContain("components/orders-service.md");
    expect(model.doStreamCalls[0]!.tools?.map((t) => t.name)).toEqual(["list_pages", "search_kb", "read_page", "read_source"]);
    expect(prompt).toContain("`read_source`");
    expect(prompt).toContain("Code beats the knowledge base");
  });

  it("offers no read_source when agents may not read source code", async () => {
    const { model } = setup([{ text: "Hi." }], { UNIVERSE_READ_SOURCES: "false" });
    await readChunks(await ask({ question: "Hi?" }));
    expect(model.doStreamCalls[0]!.tools?.map((t) => t.name)).toEqual(["list_pages", "search_kb", "read_page"]);
    expect(JSON.stringify(model.doStreamCalls[0]!.prompt)).not.toContain("`read_source`");
  });
});

describe("GET /api/conversations", () => {
  it("lists an agent's conversations and reopens one", async () => {
    setup([{ text: "Hello [kb:index.md]." }]);
    await readChunks(await ask({ question: "Hi?" }));
    const list = (await (await universe.app.request("http://127.0.0.1/api/conversations?agentId=ag_sample", { headers: AS_OWNER })).json()) as {
      conversations: { id: string }[];
    };
    expect(list.conversations).toHaveLength(1);
    const one = (await (await universe.app.request(`http://127.0.0.1/api/conversations/${list.conversations[0]!.id}`, { headers: AS_OWNER })).json()) as {
      messages: { role: string; parts: { type: string }[] }[];
    };
    expect(one.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(one.messages[1]!.parts.some((p) => p.type === "data-citations")).toBe(true);
  });
});

describe("the agent template", () => {
  const input = {
    name: "Shop",
    about: "A shop.",
    personaHint: "Friendly.",
    generated: "2026-12-14T10:00:00Z",
    sources: [{ id: "shop", revision: "abc" }],
    pages: [{ path: "index.md", title: "Shop", summary: "Start here." }],
    canReadSources: false,
  };

  it("renders the same prompt for the same agent and knowledge, byte for byte", () => {
    expect(renderSystemPrompt(input)).toBe(renderSystemPrompt(structuredClone(input)));
  });

  it("includes no current date or time", () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(renderSystemPrompt(input)).not.toContain(today);
  });

  it("leaves the persona out when there is none, and mentions read_source only when allowed", () => {
    expect(renderSystemPrompt({ ...input, personaHint: null })).not.toContain("How the team wants you to sound");
    expect(renderSystemPrompt(input)).not.toContain("read_source");
    expect(renderSystemPrompt({ ...input, canReadSources: true })).toContain("read_source");
  });

  it("rewrites the project skill's page links to page paths", () => {
    expect(aboutForPrompt("See [frontend](../../knowledgebase/components/frontend.md).")).toBe(
      "See [frontend](components/frontend.md).",
    );
  });
});
