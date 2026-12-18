// Test helpers. Publications are built by the real bigbang CLI code
// (bin/announce.js) from the repo's sample project, so these tests also check
// that what bigbang sends is what universe accepts.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { loadConfig, type Config } from "../src/config.js";
import type { PublishPublication, WithdrawPublication } from "../src/knowledge/publication.js";
import { createUniverse, type Universe } from "../src/universe.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "../..");

interface AnnounceModule {
  buildPublication(hub: string, slug: string, version: string): PublishPublication;
  buildWithdrawal(hub: string, slug: string, version: string): WithdrawPublication;
}
const announce = createRequire(import.meta.url)(path.join(REPO_ROOT, "bin/announce.js")) as AnnounceModule;

let cached: PublishPublication | null = null;

/** A fresh copy of the sample project's publication. */
export function samplePublication(): PublishPublication {
  cached ??= announce.buildPublication(REPO_ROOT, "sample", "0.0.0-test");
  return structuredClone(cached);
}

export function sampleWithdrawal(): WithdrawPublication {
  const p = samplePublication();
  return { format: p.format, action: "withdraw", bigbang: p.bigbang, hub: p.hub, project: { slug: p.project.slug } };
}

/** The sample publication under another slug and name, with `pages` edits applied. */
export function variant(
  slug: string,
  edit: (p: PublishPublication) => void = () => {},
): PublishPublication {
  const p = samplePublication();
  p.project = { ...p.project, slug, name: `Project ${slug}` };
  edit(p);
  return p;
}

/** Replaces one page's content and moves `generated` forward, as a /gravity run would. */
export function withPageChange(p: PublishPublication, pagePath: string, content: string, generated: string): void {
  const page = p.pages.find((x) => x.path === pagePath);
  if (!page) throw new Error(`no page ${pagePath}`);
  page.content = content;
  p.manifest.generated = generated;
}

export function testConfig(env: Record<string, string> = {}): Config {
  return loadConfig({ UNIVERSE_DATA_DIR: "./data-test", UNIVERSE_IN_CONTAINER: "false", ...env });
}

export function testUniverse(env: Record<string, string> = {}, now?: () => Date): Universe {
  return createUniverse(testConfig(env), {
    version: "test",
    databaseFile: ":memory:",
    ...(now ? { now } : {}),
    logError: () => {},
  });
}

/** POSTs a publication the way bigbang-kb announce does. */
export function postPublication(
  universe: Universe,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> | Response {
  return universe.app.request("http://127.0.0.1:4100/api/knowledge/publications", {
    method: "POST",
    headers: { "content-type": "application/json", "content-encoding": "gzip", ...headers },
    body: gzipSync(Buffer.from(JSON.stringify(body))),
  });
}

export function get(universe: Universe, pathAndQuery: string, headers: Record<string, string> = {}) {
  return universe.app.request(`http://127.0.0.1:4100${pathAndQuery}`, { headers });
}
