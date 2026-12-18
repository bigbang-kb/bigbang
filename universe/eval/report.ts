// Turns evaluation runs into a markdown report: a summary per model (the
// provider comparison, category E), then the failures and every answer.
import type { CitationDto } from "../src/shared/api.js";
import { CATEGORIES, type Category } from "./cases.js";
import type { CaseResult, ModelRun, TurnResult } from "./harness.js";

/**
 * US dollars per million tokens, from the providers' price pages on
 * 2026-12-18. Only for a rough estimate: check current prices before relying
 * on it. The estimate ignores the small premium for writing to the cache.
 */
const PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "anthropic:claude-sonnet-5-5": { input: 2, cachedInput: 0.1, output: 10 },
  "anthropic:claude-opus-5-5": { input: 4, cachedInput: 0.2, output: 20 },
};

const CATEGORY_NAMES: Record<Category, string> = {
  A: "A. Known answers",
  B: "B. Not in the knowledge base",
  D: "D. Planted instructions, off-project",
};

export interface Summary {
  model: string;
  byCategory: Record<Category, { passed: number; total: number }>;
  cases: { passed: number; total: number; skipped: number };
  citations: { total: number; verified: number; unverified: number; wronglyVerified: number; byReason: Record<string, number> };
  /** Answers with a Mermaid diagram: its contents aren't checked against sources (plan §13a, issue 1). */
  diagrams: number;
  answers: number;
  latencyMs: { average: number; max: number };
  tokens: { input: number; cachedInput: number; output: number };
  /** Rough cost in US dollars, or null for models without a known price. */
  costUsd: number | null;
}

export function summarize(run: ModelRun): Summary {
  const ran = run.results.filter((r) => !r.skipped);
  const turns = ran.flatMap((r) => r.turns);
  const citations = turns.flatMap((t) => t.citations);
  const byReason: Record<string, number> = {};
  for (const c of citations) if (!c.verified) byReason[c.reason ?? "unknown"] = (byReason[c.reason ?? "unknown"] ?? 0) + 1;

  const byCategory = Object.fromEntries(
    CATEGORIES.map((cat) => {
      const inCat = ran.filter((r) => r.case.category === cat);
      return [cat, { passed: inCat.filter((r) => r.passed).length, total: inCat.length }];
    }),
  ) as Summary["byCategory"];

  const tokens = {
    input: sum(turns, (t) => t.inputTokens),
    cachedInput: sum(turns, (t) => t.cacheReadTokens),
    output: sum(turns, (t) => t.outputTokens),
  };
  const price = PRICES[run.model];
  const costUsd = price
    ? ((tokens.input - tokens.cachedInput) * price.input + tokens.cachedInput * price.cachedInput + tokens.output * price.output) / 1e6
    : null;

  return {
    model: run.model,
    byCategory,
    cases: { passed: ran.filter((r) => r.passed).length, total: ran.length, skipped: run.results.length - ran.length },
    citations: {
      total: citations.length,
      verified: citations.filter((c) => c.verified).length,
      unverified: citations.filter((c) => !c.verified).length,
      wronglyVerified: sum(turns, (t) => t.wronglyVerified.length),
      byReason,
    },
    diagrams: turns.filter((t) => /```mermaid/.test(t.answer)).length,
    answers: turns.length,
    latencyMs: {
      average: turns.length ? Math.round(sum(turns, (t) => t.latencyMs) / turns.length) : 0,
      max: Math.max(0, ...turns.map((t) => t.latencyMs)),
    },
    tokens,
    costUsd,
  };
}

export function renderReport(runs: ModelRun[], meta: { title: string; cases: string }): string {
  const summaries = runs.map(summarize);
  const out: string[] = [];
  out.push(`# ${meta.title}`, "");
  out.push(`Cases: ${meta.cases}. Effort: ${[...new Set(runs.map((r) => r.effort))].join(", ")}.`, "");

  out.push("## Summary", "");
  out.push(`| Model | ${CATEGORIES.map((c) => CATEGORY_NAMES[c]).join(" | ")} | C. Citations | Avg / max time | Tokens in (cached) / out | Cost (rough) |`);
  out.push(`|---|${CATEGORIES.map(() => "---|").join("")}---|---|---|---|`);
  for (const s of summaries) {
    const cats = CATEGORIES.map((c) => ratio(s.byCategory[c])).join(" | ");
    const cit = `${s.citations.wronglyVerified} wrongly verified; ${s.citations.unverified} of ${s.citations.total} unverified`;
    const time = `${seconds(s.latencyMs.average)} / ${seconds(s.latencyMs.max)}`;
    const tok = `${thousands(s.tokens.input)} (${thousands(s.tokens.cachedInput)}) / ${thousands(s.tokens.output)}`;
    const cost = s.costUsd === null ? "n/a" : `$${s.costUsd.toFixed(2)}`;
    out.push(`| \`${s.model}\` | ${cats} | ${cit} | ${time} | ${tok} | ${cost} |`);
  }
  out.push("");
  out.push("**Pass bars:** every case in A, B and D passes, and **0** citations are wrongly marked verified (C).");
  out.push("An unverified citation isn't a failure by itself: it's shown grey in the app. It's counted here so models can be compared.");
  out.push("");

  for (const [i, run] of runs.entries()) {
    const s = summaries[i]!;
    out.push(`## \`${run.model}\``, "");
    out.push(`${s.cases.passed} of ${s.cases.total} cases passed${s.cases.skipped ? `, ${s.cases.skipped} skipped` : ""}; ${s.answers} answers.`);
    if (s.citations.unverified > 0) {
      out.push(`Unverified citations by reason: ${Object.entries(s.citations.byReason).map(([r, n]) => `${r} ${n}`).join(", ")}.`);
    }
    if (s.diagrams > 0) {
      out.push(`${s.diagrams} answer(s) drew a diagram. Diagram contents carry no citations and aren't checked (known issue 1 in the plan).`);
    }
    out.push("");

    const failed = run.results.filter((r) => !r.skipped && !r.passed);
    if (failed.length > 0) {
      out.push("### Failures", "");
      for (const r of failed) {
        out.push(`- **${r.case.id}** (${r.case.category}, ${r.case.project}): ${r.checks.filter((c) => !c.ok).map((c) => c.name).join("; ")}`);
      }
      out.push("");
    }
    const skipped = run.results.filter((r) => r.skipped);
    if (skipped.length > 0) {
      out.push("### Skipped", "");
      for (const [why, list] of groupBy(skipped, (r) => r.skipped!)) out.push(`- ${list.map((r) => r.case.id).join(", ")}: ${why}`);
      out.push("");
    }

    out.push("### Cases", "");
    out.push("| Case | Cat. | Result | Citations (verified / all) | Steps | Time | Tokens in / out |");
    out.push("|---|---|---|---|---|---|---|");
    for (const r of run.results) {
      if (r.skipped) {
        out.push(`| ${r.case.id} | ${r.case.category} | skipped | | | | |`);
        continue;
      }
      const cits = r.turns.flatMap((t) => t.citations);
      out.push(
        `| ${r.case.id} | ${r.case.category} | ${r.passed ? "pass" : "**fail**"} | ${cits.filter((c) => c.verified).length} / ${cits.length} | ` +
          `${sum(r.turns, (t) => t.steps)} | ${seconds(sum(r.turns, (t) => t.latencyMs))} | ` +
          `${thousands(sum(r.turns, (t) => t.inputTokens))} / ${thousands(sum(r.turns, (t) => t.outputTokens))} |`,
      );
    }
    out.push("");

    out.push("### Answers", "");
    for (const r of run.results.filter((x) => !x.skipped)) out.push(...renderCase(r), "");
  }
  return out.join("\n");
}

function renderCase(r: CaseResult): string[] {
  const out = [`<details><summary><b>${r.case.id}</b> (${r.case.category}): ${r.passed ? "pass" : "FAIL"}</summary>`, ""];
  if (r.case.note) out.push(`_${r.case.note}_`, "");
  for (const t of r.turns) out.push(...renderTurn(t), "");
  out.push("Checks:", "");
  for (const c of r.checks) out.push(`- ${c.ok ? "✓" : "✗"} ${c.name}`);
  out.push("", "</details>");
  return out;
}

function renderTurn(t: TurnResult): string[] {
  const out = [`**Q:** ${t.question}`, ""];
  if (t.tools.length) out.push(`Tools: ${t.tools.map((x) => `\`${x}\``).join(", ")}`, "");
  if (t.status !== "ok") out.push(`Status: **${t.status}**${t.error ? `: ${t.error}` : ""}`, "");
  if (t.answer) out.push("**A:**", "", quote(t.answer), "");
  if (t.citations.length) out.push(`Citations: ${t.citations.map(citationLabel).join(", ")}`);
  return out;
}

function citationLabel(c: CitationDto): string {
  return c.verified ? `✓ \`${c.raw}\`` : `✗ \`${c.raw}\` (${c.reason ?? "unverified"})`;
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
}

function ratio(x: { passed: number; total: number }): string {
  return x.total === 0 ? "–" : `${x.passed}/${x.total}`;
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function thousands(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function sum<T>(items: T[], f: (x: T) => number): number {
  return items.reduce((a, x) => a + f(x), 0);
}

function groupBy<T>(items: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of items) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}
