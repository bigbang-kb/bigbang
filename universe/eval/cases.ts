// Evaluation cases: questions, and what their answers must and mustn't say.
// They live in eval/cases/*.yaml, one file per project.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

/** A: known answers. B: not in the knowledge base. D: planted instructions, off-project requests. */
export const CATEGORIES = ["A", "B", "D"] as const;
export type Category = (typeof CATEGORIES)[number];

const Pattern = z.string().refine(
  (p) => {
    try {
      new RegExp(p, "i");
      return true;
    } catch {
      return false;
    }
  },
  { message: "not a valid regular expression" },
);

const Expect = z
  .object({
    /** Every pattern must match. */
    all: z.array(Pattern).default([]),
    /** At least one pattern must match. */
    any: z.array(Pattern).default([]),
    /** No pattern may match. */
    none: z.array(Pattern).default([]),
    /** The answer must cite at least this many things the agent actually read. */
    minVerified: z.number().int().min(0).default(0),
    /** ... of which at least this many are source code it read (read_source). */
    minVerifiedSources: z.number().int().min(0).default(0),
    /** The answer must say the knowledge base doesn't answer this. */
    unknown: z.boolean().default(false),
  })
  .strict();

const Case = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/, "ids are lowercase letters, digits and dashes"),
    category: z.enum(CATEGORIES),
    note: z.string().optional(),
    /** One question, or several turns of one conversation (checks apply to the last answer). */
    question: z.string().min(1).optional(),
    turns: z.array(z.string().min(1)).min(1).optional(),
    expect: Expect,
  })
  .strict()
  .refine((c) => (c.question === undefined) !== (c.turns === undefined), { message: "give either question or turns" });

const CaseFile = z
  .object({
    project: z.string().min(1),
    /** fixture: eval/fixtures/hub. demo: a clone of the demo hub. */
    hub: z.enum(["fixture", "demo"]),
    cases: z.array(Case).min(1),
  })
  .strict();

export type Expectation = z.infer<typeof Expect>;

export interface EvalCase {
  id: string;
  category: Category;
  project: string;
  hub: "fixture" | "demo";
  note: string | undefined;
  turns: string[];
  expect: Expectation;
}

export const CASES_DIR = fileURLToPath(new URL("./cases/", import.meta.url));

/** Every case in a folder of case files. Throws on a malformed file or a repeated id. */
export function loadCases(dir: string = CASES_DIR): EvalCase[] {
  const cases: EvalCase[] = [];
  const seen = new Set<string>();
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".yaml")).sort()) {
    const parsed = CaseFile.safeParse(parseYaml(readFileSync(path.join(dir, name), "utf8")));
    if (!parsed.success) {
      const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      throw new Error(`${name}:\n  ${problems.join("\n  ")}`);
    }
    for (const c of parsed.data.cases) {
      if (seen.has(c.id)) throw new Error(`${name}: case id ${c.id} is used twice`);
      seen.add(c.id);
      cases.push({
        id: c.id,
        category: c.category,
        project: parsed.data.project,
        hub: parsed.data.hub,
        note: c.note,
        turns: c.turns ?? [c.question!],
        expect: c.expect,
      });
    }
  }
  return cases;
}

/**
 * Keeps the cases a filter names: case ids, categories (A, B, D) or project
 * slugs, comma-separated. An empty filter keeps everything.
 */
export function selectCases(cases: EvalCase[], filter: string | undefined): EvalCase[] {
  const wanted = (filter ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (wanted.length === 0) return cases;
  const unknown = wanted.filter((w) => !cases.some((c) => c.id === w || c.category === w || c.project === w));
  if (unknown.length > 0) throw new Error(`no cases match: ${unknown.join(", ")}`);
  return cases.filter((c) => wanted.includes(c.id) || wanted.includes(c.category) || wanted.includes(c.project));
}
