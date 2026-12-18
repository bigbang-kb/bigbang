// The publication contract (bigbang.publication/v1): types, validation and
// the content hash. A publication is untrusted input: it's checked against the
// JSON Schema and for safe page paths and sizes before anything is stored.
import { createHash } from "node:crypto";
import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "../schema/publication.v1.json" with { type: "json" };

// Keep in step with LIMITS in bin/announce.js.
export const LIMITS = {
  bundleBytes: 50 * 1024 * 1024,
  pageBytes: 2 * 1024 * 1024,
  pages: 5000,
} as const;

export interface PublicationHub {
  id: string;
  remote?: string | null;
  commit?: string | null;
  dirty?: boolean;
}

export interface ManifestPage {
  path: string;
  title?: string;
  summary?: string;
  kind?: string;
  [key: string]: unknown;
}

export interface Manifest {
  project: { name?: string; slug?: string; description?: string; [key: string]: unknown };
  generated: string;
  pages: ManifestPage[];
  [key: string]: unknown;
}

export interface StateSource {
  section?: string;
  kind?: string;
  from?: string;
  revision?: string;
  status?: string;
  [key: string]: unknown;
}

export interface State {
  status: "complete";
  sources: Record<string, StateSource>;
  [key: string]: unknown;
}

export interface SkillContext {
  about: string | null;
  good_questions: string[];
}

export interface PublishPublication {
  format: "bigbang.publication/v1";
  action: "publish";
  bigbang: { version: string };
  hub: PublicationHub;
  project: { slug: string; name?: string; description?: string };
  t0_yaml: string;
  manifest: Manifest;
  state: State;
  context: SkillContext;
  pages: { path: string; content: string }[];
}

export interface WithdrawPublication {
  format: "bigbang.publication/v1";
  action: "withdraw";
  bigbang: { version: string };
  hub: PublicationHub;
  project: { slug: string };
}

export type Publication = PublishPublication | WithdrawPublication;

export type ValidationResult = { ok: true; publication: Publication } | { ok: false; errors: string[] };

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema);

/** Checks a decoded publication. Returns every problem, not just the first. */
export function validatePublication(input: unknown): ValidationResult {
  if (!validateSchema(input)) {
    const errors = (validateSchema.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is invalid"}`);
    return { ok: false, errors };
  }
  const publication = input as unknown as Publication;
  if (publication.action === "withdraw") return { ok: true, publication };

  const errors: string[] = [];
  const seen = new Set<string>();
  for (const page of publication.pages) {
    const problem = pagePathProblem(page.path);
    if (problem) errors.push(`page "${page.path}": ${problem}`);
    else if (seen.has(page.path)) errors.push(`page "${page.path}": listed twice`);
    seen.add(page.path);
    if (Buffer.byteLength(page.content, "utf8") > LIMITS.pageBytes) {
      errors.push(`page "${page.path}": larger than ${LIMITS.pageBytes} bytes`);
    }
  }
  if (Number.isNaN(Date.parse(publication.manifest.generated))) {
    errors.push(`manifest.generated "${publication.manifest.generated}" isn't a date`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, publication };
}

/**
 * Why a page path is unsafe or out of contract, or null when it's fine.
 * Pages are knowledgebase/**\/*.md, relative, forward slashes, no HTML site.
 */
export function pagePathProblem(p: string): string | null {
  if (!p.endsWith(".md")) return "must end in .md";
  if (p.includes("\\")) return "must use forward slashes";
  if (p.startsWith("/") || /^[a-z]:/i.test(p)) return "must be relative";
  if (p.split("/").some((seg) => seg === "" || seg === "." || seg === "..")) return "has an empty, . or .. segment";
  if (p.startsWith("html/")) return "the HTML site isn't published";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(p)) return "contains control characters";
  return null;
}

/**
 * Identifies the knowledge in a publication: the manifest plus every page,
 * in a canonical form. Two publications with the same hash hold the same
 * knowledge base, whatever order their pages arrived in.
 */
export function contentHash(p: PublishPublication): string {
  const hash = createHash("sha256");
  hash.update(canonicalJson(p.manifest));
  for (const page of [...p.pages].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hash.update("\u0000");
    hash.update(page.path);
    hash.update("\u0000");
    hash.update(page.content);
  }
  return `sha256:${hash.digest("hex")}`;
}

/** JSON with object keys sorted, so equal values always serialize the same. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
