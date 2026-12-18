// The read_source tool in a chat: a stand-in model reads a real (local) git
// repository at the snapshot's revision, and cites what it read.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { SourceReader } from "../src/knowledge/sources.js";
import { createUniverse, type Universe } from "../src/universe.js";
import { samplePublication, testConfig } from "./helpers.js";
import { readChunks, resolverFor, scriptedModel, type ScriptStep } from "./scripted-model.js";

let tmp: string;
let repoUrl: string;
let revision: string;
let universe: Universe;

beforeAll(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "universe-read-source-"));
  const work = path.join(tmp, "repo");
  mkdirSync(path.join(work, "src"), { recursive: true });
  writeFileSync(path.join(work, "src/charge.js"), Array.from({ length: 120 }, (_, i) => `// line ${i + 1}`).join("\n") + "\n");
  writeFileSync(path.join(work, ".env"), "KEY=secret\n");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: work, encoding: "utf8" }).trim();
  git("init", "--quiet");
  git("add", "-A");
  git("commit", "--quiet", "-m", "init");
  revision = git("rev-parse", "HEAD");
  repoUrl = pathToFileURL(work).href;
});

afterAll(() => rmSync(tmp, { recursive: true, force: true }));
afterEach(() => universe?.close());

function setup(script: ScriptStep[]) {
  const model = scriptedModel(script);
  universe = createUniverse(testConfig(), {
    version: "test",
    databaseFile: ":memory:",
    resolveModel: resolverFor(model),
    logError: () => {},
    sources: new SourceReader({ cacheDir: path.join(tmp, "cache"), gitHome: null, allowedHosts: null, allowFileRemotesForTests: true }),
  });
  const p = samplePublication();
  (p.state as { sources: Record<string, unknown> }).sources = {
    shop: { section: "project", kind: "git", from: repoUrl, revision, status: "read" },
  };
  universe.registry.publish(p, "local");
  return model;
}

async function ask(question: string) {
  const res = await universe.app.request("http://127.0.0.1:4100/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "universe_owner=own_00000000-0000-4000-8000-0000000000aa" },
    body: JSON.stringify({ agentId: "ag_sample", question }),
  });
  expect(res.status).toBe(200);
  return readChunks(res);
}

describe("read_source", () => {
  it("reads code at the snapshot's revision and verifies citations against the lines read", async () => {
    setup([
      { tools: [{ name: "read_source", input: { source: "shop", path: "src/charge.js", startLine: 61, endLine: 85 } }] },
      { tools: [{ name: "read_source", input: { source: "shop", path: ".env" } }] },
      { tools: [{ name: "read_source", input: { source: "elsewhere", path: "a.js" } }] },
      { text: "It's set on line 61 [src:shop:src/charge.js#L61-L65]. Not read: [src:shop:src/charge.js#L100-L101]." },
    ]);
    const chunks = await ask("Where is the charge set?");

    const outputs = chunks.filter((c) => c.type === "tool-output-available").map((c) => c.output as Record<string, unknown>);
    expect(outputs[0]).toMatchObject({ source: "shop", path: "src/charge.js", revision, startLine: 61, endLine: 85, totalLines: 120 });
    expect(String(outputs[0]!.text).split("\n")[0]).toBe("61| // line 61");
    expect(outputs[1]!.unavailable).toMatch(/\.env is never read/);
    expect(outputs[2]!.unavailable).toMatch(/There's no source "elsewhere". The sources are: shop/);

    const citations = chunks.find((c) => c.type === "data-citations")!.data as { raw: string; verified: boolean; reason?: string }[];
    expect(citations.map((c) => [c.raw, c.verified, c.reason])).toEqual([
      ["[src:shop:src/charge.js#L61-L65]", true, undefined],
      ["[src:shop:src/charge.js#L100-L101]", false, "lines_outside"],
    ]);

    const evidence = universe.db.$client.prepare("SELECT kind, source_id, path, revision, line_start, line_end FROM evidence").all();
    expect(evidence).toEqual([{ kind: "src", source_id: "shop", path: "src/charge.js", revision, line_start: 61, line_end: 85 }]);
    const calls = universe.db.$client.prepare("SELECT tool, refs_json, ok FROM tool_calls ORDER BY rowid").all();
    expect(calls).toEqual([
      { tool: "read_source", refs_json: '["src:shop:src/charge.js#L61-L85"]', ok: 1 },
      { tool: "read_source", refs_json: "[]", ok: 1 },
      { tool: "read_source", refs_json: "[]", ok: 1 },
    ]);
  });
});
