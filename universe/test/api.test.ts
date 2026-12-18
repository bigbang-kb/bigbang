// The HTTP API, called the way bigbang-kb announce and the web app call it.
import { afterEach, describe, expect, it } from "vitest";
import type { Universe } from "../src/universe.js";
import { get, postPublication, samplePublication, sampleWithdrawal, testUniverse, variant } from "./helpers.js";

const TOKEN = "a-publish-token-for-tests";
let universe: Universe;
afterEach(() => universe?.close());

describe("GET /api/health", () => {
  it("identifies a universe, so bigbang can find a local one", async () => {
    universe = testUniverse();
    const res = await get(universe, "/api/health");
    expect(await res.json()).toEqual({ service: "bigbang-universe", version: "test", mode: "local" });
  });
});

describe("POST /api/knowledge/publications", () => {
  it("local mode: publishes without a token and reports the new agent", async () => {
    universe = testUniverse();
    const res = await postPublication(universe, samplePublication());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      status: "created",
      project: "sample",
      agent: { id: "ag_sample", status: "active", version: 1 },
    });
  });

  it("reports an unchanged publication with 200", async () => {
    universe = testUniverse();
    await postPublication(universe, samplePublication());
    const res = await postPublication(universe, samplePublication());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "unchanged" });
  });

  it("accepts an uncompressed body", async () => {
    universe = testUniverse();
    const res = await universe.app.request("http://127.0.0.1/api/knowledge/publications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(samplePublication()),
    });
    expect(res.status).toBe(201);
  });

  it("shared mode: refuses a publication without the token", async () => {
    universe = testUniverse({ UNIVERSE_MODE: "shared", UNIVERSE_PUBLISH_TOKEN: TOKEN });
    const res = await postPublication(universe, samplePublication());
    expect(res.status).toBe(401);
    expect(universe.agents.list()).toEqual([]);
  });

  it("shared mode: publishes with the token", async () => {
    universe = testUniverse({ UNIVERSE_MODE: "shared", UNIVERSE_PUBLISH_TOKEN: TOKEN });
    const res = await postPublication(universe, samplePublication(), { authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(201);
  });

  it("refuses a wrong token, in either mode", async () => {
    universe = testUniverse({ UNIVERSE_PUBLISH_TOKEN: TOKEN });
    const res = await postPublication(universe, samplePublication(), { authorization: "Bearer wrong-token" });
    expect(res.status).toBe(401);
  });

  it("refuses an invalid publication and says why", async () => {
    universe = testUniverse();
    const bad = samplePublication();
    bad.pages[0]!.path = "../escape.md";
    const res = await postPublication(universe, bad);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; details: string[] };
    expect(body.error).toBe("invalid publication");
    expect(body.details.join("\n")).toContain("../escape.md");
  });

  it("refuses a body that isn't gzip or isn't JSON", async () => {
    universe = testUniverse();
    const notGzip = await universe.app.request("http://127.0.0.1/api/knowledge/publications", {
      method: "POST",
      headers: { "content-type": "application/json", "content-encoding": "gzip" },
      body: "{}",
    });
    expect(notGzip.status).toBe(400);
    const notJson = await universe.app.request("http://127.0.0.1/api/knowledge/publications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(notJson.status).toBe(400);
  });

  it("refuses other content types, which a web form could send", async () => {
    universe = testUniverse();
    const res = await universe.app.request("http://127.0.0.1/api/knowledge/publications", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify(samplePublication()),
    });
    expect(res.status).toBe(415);
  });

  it("refuses publications sent by another site's page", async () => {
    universe = testUniverse();
    const res = await postPublication(universe, samplePublication(), { "sec-fetch-site": "cross-site" });
    expect(res.status).toBe(403);
  });

  it("refuses a publication from another hub with 409", async () => {
    universe = testUniverse();
    await postPublication(universe, samplePublication());
    const other = variant("other", (p) => (p.hub = { ...p.hub, id: "github.com/someone/else" }));
    expect((await postPublication(universe, other)).status).toBe(409);
  });

  it("withdraws a project and archives its agent", async () => {
    universe = testUniverse();
    await postPublication(universe, samplePublication());
    const res = await postPublication(universe, sampleWithdrawal());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "withdrawn",
      project: "sample",
      agent: { id: "ag_sample", status: "archived", version: 1 },
    });
    expect(await (await get(universe, "/api/agents")).json()).toEqual({ agents: [] });
  });

  it("answers 404 when withdrawing a project it never had", async () => {
    universe = testUniverse();
    expect((await postPublication(universe, sampleWithdrawal())).status).toBe(404);
  });
});

describe("local mode host check", () => {
  it("answers only on loopback names, against DNS rebinding", async () => {
    universe = testUniverse();
    expect((await universe.app.request("http://localhost:4100/api/health")).status).toBe(200);
    expect((await universe.app.request("http://[::1]:4100/api/health")).status).toBe(200);
    expect((await universe.app.request("http://evil.example:4100/api/health")).status).toBe(421);
  });

  it("doesn't apply in shared mode, behind a proxy", async () => {
    universe = testUniverse({ UNIVERSE_MODE: "shared", UNIVERSE_PUBLISH_TOKEN: TOKEN });
    expect((await universe.app.request("http://universe.internal/api/health")).status).toBe(200);
  });
});

describe("agents API", () => {
  async function published(): Promise<Universe> {
    const u = testUniverse();
    await postPublication(u, samplePublication());
    return u;
  }

  it("lists the agents for the dropdown", async () => {
    universe = await published();
    const body = await (await get(universe, "/api/agents")).json();
    expect(body).toEqual({
      agents: [{ id: "ag_sample", project: "sample", name: "Sample", description: expect.any(String), status: "active", version: 1 }],
    });
  });

  it("describes one agent, with starter questions and freshness", async () => {
    universe = await published();
    const body = (await (await get(universe, "/api/agents/ag_sample")).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ id: "ag_sample", model: "anthropic:claude-sonnet-5-5", about: expect.any(String) });
    expect((body.starterQuestions as string[]).length).toBeGreaterThan(0);
    expect(body.freshness).toMatchObject({ generated: expect.any(String), sources: expect.any(Array) });
  });

  it("lists and reads the knowledge base pages", async () => {
    universe = await published();
    const list = (await (await get(universe, "/api/agents/ag_sample/pages")).json()) as { pages: { path: string }[] };
    expect(list.pages.map((p) => p.path)).toContain("components/orders-service.md");

    const page = await (await get(universe, "/api/agents/ag_sample/pages/components/orders-service.md")).json();
    expect(page).toMatchObject({ path: "components/orders-service.md", section: null });

    const section = await get(universe, "/api/agents/ag_sample/pages/build-and-deploy.md?section=pipelines");
    expect(await section.json()).toMatchObject({ section: "pipelines" });
  });

  it("answers 404 for unknown agents and pages, and for unsafe paths", async () => {
    universe = await published();
    expect((await get(universe, "/api/agents/ag_nope")).status).toBe(404);
    expect((await get(universe, "/api/agents/ag_sample/pages/nope.md")).status).toBe(404);
    expect((await get(universe, "/api/agents/ag_sample/pages/..%2Fx.md")).status).toBe(404);
  });

  it("hides archived agents but still finds them by id", async () => {
    universe = await published();
    await postPublication(universe, sampleWithdrawal());
    expect((await get(universe, "/api/agents/ag_sample")).status).toBe(200);
  });
});
