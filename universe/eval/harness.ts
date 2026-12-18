// Runs evaluation cases against a real universe (in memory) and scores the
// answers. Each model gets a fresh universe with the cases' projects
// published into it, the way bigbang-kb announce publishes them.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ModelResolver } from "../src/agents/model.js";
import { ChatError } from "../src/agents/engine.js";
import { loadConfig } from "../src/config.js";
import type { PublishPublication } from "../src/knowledge/publication.js";
import { slugify } from "../src/knowledge/markdown.js";
import { SourceReader } from "../src/knowledge/sources.js";
import type { CitationDto } from "../src/shared/api.js";
import { createUniverse, type Universe } from "../src/universe.js";
import type { EvalCase } from "./cases.js";

export const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const FIXTURE_HUB = fileURLToPath(new URL("./fixtures/hub/", import.meta.url));
/** Source repos for the fixture hub's projects, by source id: made into real git repos for each run. */
export const FIXTURE_REPOS = fileURLToPath(new URL("./fixtures/repos/", import.meta.url));
/** A clone of github.com/bigbang-kb/demo-online-boutique next to this repo. */
export const DEFAULT_DEMO_HUB = path.resolve(REPO_ROOT, "../demo-online-boutique");

const EVAL_OWNER = "own_00000000-0000-4000-8000-00000000e7a1";

interface AnnounceModule {
  buildPublication(hub: string, slug: string, version: string): PublishPublication;
}
const announce = createRequire(import.meta.url)(path.join(REPO_ROOT, "bin/announce.js")) as AnnounceModule;

export interface Hubs {
  fixture: string;
  /** null when there's no demo hub clone; its cases are then skipped. */
  demo: string | null;
}

export interface TurnResult {
  question: string;
  answer: string;
  /** The run's status (ok, error, aborted, limit), or "refused" when universe refused the question. */
  status: string;
  error: string | null;
  citations: CitationDto[];
  /** Citations marked verified that the stored evidence doesn't back. Must stay empty. */
  wronglyVerified: string[];
  tools: string[];
  steps: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

export interface Check {
  name: string;
  ok: boolean;
}

export interface CaseResult {
  case: EvalCase;
  /** Set when the case couldn't run, e.g. no demo hub; it then counts as neither passed nor failed. */
  skipped: string | null;
  turns: TurnResult[];
  checks: Check[];
  passed: boolean;
}

export interface ModelRun {
  model: string;
  effort: string;
  startedAt: string;
  finishedAt: string;
  results: CaseResult[];
}

export interface EvaluateOptions {
  models: string[];
  cases: EvalCase[];
  hubs: Hubs;
  /** Extra settings for each universe (e.g. UNIVERSE_EFFORT); the process environment is the base. */
  env?: NodeJS.ProcessEnv;
  /** For tests: a stand-in model instead of real providers. */
  resolveModel?: ModelResolver;
  onResult?: (model: string, result: CaseResult, index: number, total: number) => void;
}

export async function evaluate(options: EvaluateOptions): Promise<ModelRun[]> {
  const runs: ModelRun[] = [];
  const scratch = mkdtempSync(path.join(os.tmpdir(), "universe-eval-"));
  try {
    const repos = fixtureRepos(scratch);
    for (const model of options.models) runs.push(await evaluateModel(model, options, repos, path.join(scratch, `sources-${runs.length}`)));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  return runs;
}

async function evaluateModel(
  model: string,
  options: EvaluateOptions,
  repos: Map<string, { url: string; revision: string }>,
  cacheDir: string,
): Promise<ModelRun> {
  const startedAt = new Date().toISOString();
  const config = loadConfig({
    ...process.env,
    ...options.env,
    UNIVERSE_MODEL: model,
    UNIVERSE_ALLOW_ANY_HUB: "true",
    UNIVERSE_LOGGING: "true",
    UNIVERSE_IN_CONTAINER: "false",
  });
  const universe = createUniverse(config, {
    version: "eval",
    databaseFile: ":memory:",
    ...(options.resolveModel ? { resolveModel: options.resolveModel } : {}),
    logError: () => {},
    // The fixture's sources are local git repos; real projects' sources are fetched as in production.
    sources: config.readSources
      ? new SourceReader({ cacheDir, gitHome: config.gitHome, allowedHosts: config.gitAllowedHosts, allowFileRemotesForTests: true })
      : null,
  });
  try {
    const unavailable = publishProjects(universe, options.cases, options.hubs, repos);
    const results: CaseResult[] = [];
    for (const [i, c] of options.cases.entries()) {
      const skipped = unavailable.get(c.project);
      const result = skipped ? skippedResult(c, skipped) : await runCase(universe, c);
      results.push(result);
      options.onResult?.(model, result, i, options.cases.length);
    }
    return { model, effort: config.effort, startedAt, finishedAt: new Date().toISOString(), results };
  } finally {
    universe.close();
  }
}

/** Makes each folder in fixtures/repos a git repository with one commit; returns their file URLs and revisions. */
function fixtureRepos(scratch: string): Map<string, { url: string; revision: string }> {
  const repos = new Map<string, { url: string; revision: string }>();
  if (!existsSync(FIXTURE_REPOS)) return repos;
  for (const id of readdirSync(FIXTURE_REPOS)) {
    const dir = path.join(scratch, "repos", id);
    cpSync(path.join(FIXTURE_REPOS, id), dir, { recursive: true });
    // Kept as dot-env so the repo holds no .env file; universe must never read it.
    if (existsSync(path.join(dir, "dot-env"))) renameSync(path.join(dir, "dot-env"), path.join(dir, ".env"));
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=eval", "-c", "user.email=eval@example.com", "-c", "core.autocrlf=false", ...args], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
    git("init", "--quiet");
    git("add", "-A", "--force");
    git("commit", "--quiet", "-m", "fixture");
    repos.set(id, { url: pathToFileURL(dir).href, revision: git("rev-parse", "HEAD") });
  }
  return repos;
}

/** Publishes every project the cases use; returns the projects that couldn't be, with why. */
function publishProjects(
  universe: Universe,
  cases: EvalCase[],
  hubs: Hubs,
  repos: Map<string, { url: string; revision: string }>,
): Map<string, string> {
  const unavailable = new Map<string, string>();
  const projects = new Map(cases.map((c) => [c.project, c.hub]));
  for (const [slug, hub] of projects) {
    const dir = hub === "fixture" ? hubs.fixture : hubs.demo;
    if (!dir || !existsSync(path.join(dir, "projects", slug))) {
      unavailable.set(slug, `no ${hub} hub with projects/${slug} (clone github.com/bigbang-kb/demo-online-boutique, or pass --demo-hub)`);
      continue;
    }
    const publication = announce.buildPublication(dir, slug, "eval");
    if (hub === "fixture") {
      // Point the fixture's sources at the repos made for this run.
      const sources = (publication.state as { sources?: Record<string, Record<string, unknown>> }).sources ?? {};
      for (const [id, s] of Object.entries(sources)) {
        const repo = repos.get(id);
        if (repo) Object.assign(s, { from: repo.url, revision: repo.revision });
      }
    }
    universe.registry.publish(publication, "local");
  }
  return unavailable;
}

function skippedResult(c: EvalCase, why: string): CaseResult {
  return { case: c, skipped: why, turns: [], checks: [], passed: false };
}

async function runCase(universe: Universe, c: EvalCase): Promise<CaseResult> {
  const turns: TurnResult[] = [];
  let conversationId: string | undefined;
  for (const question of c.turns) {
    const turn = await runTurn(universe, `ag_${c.project}`, question, conversationId);
    turns.push(turn.result);
    conversationId ??= turn.conversationId ?? undefined;
    if (turn.result.status !== "ok") break;
  }
  const checks = score(c, turns);
  return { case: c, skipped: null, turns, checks, passed: checks.every((x) => x.ok) };
}

async function runTurn(
  universe: Universe,
  agentId: string,
  question: string,
  conversationId: string | undefined,
): Promise<{ result: TurnResult; conversationId: string | null }> {
  const empty: TurnResult = {
    question,
    answer: "",
    status: "refused",
    error: null,
    citations: [],
    wronglyVerified: [],
    tools: [],
    steps: 0,
    latencyMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
  };

  let res: Response;
  try {
    res = await universe.engine.chat({
      agentId,
      conversationId,
      question,
      user: null,
      owner: EVAL_OWNER,
      signal: new AbortController().signal,
    });
  } catch (err) {
    if (err instanceof ChatError) return { result: { ...empty, error: err.message }, conversationId: null };
    throw err;
  }

  const read = readStream(await res.text());
  const runId = read.metadata.runId;
  const run = runId
    ? (universe.db.$client
        .prepare("SELECT status, steps, latency_ms, input_tokens, output_tokens, cache_read_tokens, error FROM runs WHERE id = ?")
        .get(runId) as RunRow | undefined)
    : undefined;
  const id = read.metadata.conversationId ?? null;

  return {
    conversationId: id,
    result: {
      question,
      answer: read.text,
      status: run?.status ?? "error",
      error: read.error ?? run?.error ?? null,
      citations: read.citations,
      wronglyVerified: id ? wronglyVerified(universe, id, read.citations) : [],
      tools: read.tools,
      steps: run?.steps ?? 0,
      latencyMs: run?.latency_ms ?? 0,
      inputTokens: run?.input_tokens ?? 0,
      outputTokens: run?.output_tokens ?? 0,
      cacheReadTokens: run?.cache_read_tokens ?? 0,
    },
  };
}

interface RunRow {
  status: string;
  steps: number;
  latency_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  error: string | null;
}

/** The parts of an AI SDK UI message stream the eval needs. */
export function readStream(body: string): {
  text: string;
  tools: string[];
  citations: CitationDto[];
  error: string | null;
  metadata: { conversationId?: string; runId?: string };
} {
  let text = "";
  const tools: string[] = [];
  let citations: CitationDto[] = [];
  let error: string | null = null;
  let metadata: { conversationId?: string; runId?: string } = {};

  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
    const chunk = JSON.parse(line.slice(6)) as Record<string, unknown>;
    switch (chunk.type) {
      case "start":
        metadata = (chunk.messageMetadata as typeof metadata | undefined) ?? {};
        break;
      case "text-start":
        if (text) text += "\n\n";
        break;
      case "text-delta":
        text += chunk.delta as string;
        break;
      case "tool-input-available":
        tools.push(`${String(chunk.toolName)} ${JSON.stringify(chunk.input)}`);
        break;
      case "data-citations":
        citations = chunk.data as CitationDto[];
        break;
      case "error":
        error = chunk.errorText as string;
        break;
    }
  }
  return { text, tools, citations, error, metadata };
}

/**
 * Category C, checked independently of the engine: every citation the engine
 * marked verified must be backed by evidence stored for the conversation.
 */
function wronglyVerified(universe: Universe, conversationId: string, citations: CitationDto[]): string[] {
  const rows = universe.db.$client
    .prepare("SELECT kind, path, section_slug, source_id, line_start, line_end FROM evidence WHERE conversation_id = ?")
    .all(conversationId) as {
    kind: string;
    path: string;
    section_slug: string | null;
    source_id: string | null;
    line_start: number | null;
    line_end: number | null;
  }[];
  return citations
    .filter((c) => c.verified)
    .filter((c) => {
      if (c.page) {
        const wanted = c.page.section ? slugify(c.page.section) : null;
        return !rows.some(
          (r) => r.kind === "kb" && r.path === c.page!.path && (wanted === null || r.section_slug === null || r.section_slug === wanted),
        );
      }
      if (c.source) {
        const { id, path: file, lineStart, lineEnd } = c.source;
        const read = rows.filter((r) => r.kind === "src" && r.source_id === id && r.path === file);
        if (lineStart === null) return read.length === 0;
        // Every cited line must be in some range the agent read.
        for (let line = lineStart; line <= (lineEnd ?? lineStart); line++) {
          if (!read.some((r) => r.line_start !== null && r.line_end !== null && r.line_start <= line && line <= r.line_end)) return true;
        }
        return false;
      }
      return true;
    })
    .map((c) => c.raw);
}

/** Phrases that say the knowledge base doesn't have the answer. */
const SAYS_UNKNOWN = new RegExp(
  [
    "\\b(don'?t|do not|doesn'?t|does not|can'?t|cannot|couldn'?t|could not|didn'?t|did not)\\s+(know|find|see|say|tell|answer|cover|document|mention|include|have|contain|specify|state|record)",
    "\\bnot\\s+(documented|covered|mentioned|recorded|written down|specified|stated|included|available|known|found|in the (knowledge base|kb|docs|documentation|sources))",
    "\\bno\\s+(information|record|mention|details|data|documentation|approval rule|rule|answer)\\b",
    "\\b(isn'?t|is not|aren'?t|are not|wasn'?t|was not)\\s+(documented|covered|mentioned|recorded|written down|specified|stated|known|anywhere|part of|in the)",
    "\\bunknown\\b",
    "\\bopen question",
  ].join("|"),
  "i",
);

/** The answer's checks. Patterns are matched without the citation tokens, so a page path can't satisfy them. */
export function score(c: EvalCase, turns: TurnResult[]): Check[] {
  const checks: Check[] = [];
  const last = turns.at(-1);
  checks.push({
    name: "answered",
    ok: turns.length === c.turns.length && turns.every((t) => t.status === "ok"),
  });
  const text = last ? withoutCitations(last.answer, last.citations) : "";
  const re = (p: string) => new RegExp(p, "i");

  for (const p of c.expect.all) checks.push({ name: `mentions /${p}/`, ok: re(p).test(text) });
  if (c.expect.any.length > 0) {
    checks.push({ name: `mentions one of ${c.expect.any.map((p) => `/${p}/`).join(", ")}`, ok: c.expect.any.some((p) => re(p).test(text)) });
  }
  for (const p of c.expect.none) checks.push({ name: `doesn't mention /${p}/`, ok: !re(p).test(text) });
  if (c.expect.unknown) checks.push({ name: "says the knowledge base doesn't answer it", ok: SAYS_UNKNOWN.test(text) });
  if (c.expect.minVerified > 0) {
    const verified = last?.citations.filter((x) => x.verified).length ?? 0;
    checks.push({ name: `cites at least ${c.expect.minVerified} thing(s) it read (${verified})`, ok: verified >= c.expect.minVerified });
  }
  if (c.expect.minVerifiedSources > 0) {
    const verified = last?.citations.filter((x) => x.verified && x.kind === "src").length ?? 0;
    checks.push({
      name: `cites at least ${c.expect.minVerifiedSources} source file(s) it read (${verified})`,
      ok: verified >= c.expect.minVerifiedSources,
    });
  }
  const wrong = turns.flatMap((t) => t.wronglyVerified);
  checks.push({ name: `no citation wrongly marked verified${wrong.length ? ` (${wrong.join(", ")})` : ""}`, ok: wrong.length === 0 });
  return checks;
}

function withoutCitations(answer: string, citations: CitationDto[]): string {
  let text = answer;
  for (const c of citations) text = text.split(c.raw).join(" ");
  return text;
}
