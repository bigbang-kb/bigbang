// npm run eval -- [--model provider:model[,…]] [--cases ids|A,B,D|project] [--demo-hub path] [--list]
//
// Asks every selected case of every model and writes a report to
// eval/reports/. This calls the model providers and costs money; --list shows
// what would run without calling anything.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig } from "../src/config.js";
import { loadCases, selectCases } from "./cases.js";
import { DEFAULT_DEMO_HUB, FIXTURE_HUB, evaluate } from "./harness.js";
import { renderReport, summarize } from "./report.js";

const REPORTS_DIR = fileURLToPath(new URL("./reports/", import.meta.url));

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      model: { type: "string" },
      cases: { type: "string" },
      "demo-hub": { type: "string" },
      list: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log("npm run eval -- [--model provider:model[,...]] [--cases ids|A,B,D|project] [--demo-hub path] [--list]");
    return 0;
  }

  const cases = selectCases(loadCases(), values.cases);
  const models = (values.model ?? loadConfig({ ...process.env, UNIVERSE_IN_CONTAINER: "false" }).model)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const demo = path.resolve(values["demo-hub"] ?? DEFAULT_DEMO_HUB);
  const hubs = { fixture: FIXTURE_HUB, demo: existsSync(demo) ? demo : null };
  const answers = cases.reduce((n, c) => n + c.turns.length, 0);

  console.log(`${cases.length} cases (${answers} answers) on ${models.join(", ")}.`);
  console.log(`Demo hub: ${hubs.demo ?? `not found at ${demo}; its cases will be skipped`}`);
  if (values.list) {
    for (const c of cases) console.log(`  ${c.id.padEnd(24)} ${c.category}  ${c.project.padEnd(16)} ${c.turns.join(" → ")}`);
    return 0;
  }
  console.log("This calls the model provider for every answer.\n");

  const runs = await evaluate({
    models,
    cases,
    hubs,
    onResult: (model, r, i, total) => {
      const mark = r.skipped ? "skip" : r.passed ? "pass" : "FAIL";
      const why = r.skipped ? "" : r.checks.filter((c) => !c.ok).map((c) => c.name).join("; ");
      console.log(`[${model}] ${String(i + 1).padStart(2)}/${total} ${mark}  ${r.case.id}${why ? `  ${why}` : ""}`);
    },
  });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const name = `${stamp}-${models.map((m) => m.replace(/[^a-z0-9.-]+/gi, "_")).join("+")}`;
  mkdirSync(REPORTS_DIR, { recursive: true });
  const report = renderReport(runs, { title: `Universe evaluation, ${stamp}`, cases: values.cases ?? "all" });
  writeFileSync(path.join(REPORTS_DIR, `${name}.md`), report);
  writeFileSync(path.join(REPORTS_DIR, `${name}.json`), JSON.stringify(runs, null, 2));

  console.log("");
  let ok = true;
  for (const run of runs) {
    const s = summarize(run);
    ok &&= s.cases.passed === s.cases.total && s.citations.wronglyVerified === 0;
    const cost = s.costUsd === null ? "" : `, about $${s.costUsd.toFixed(2)}`;
    console.log(`${run.model}: ${s.cases.passed}/${s.cases.total} passed, ${s.citations.wronglyVerified} wrongly verified citations${cost}`);
  }
  console.log(`Report: ${path.join(REPORTS_DIR, `${name}.md`)}`);
  return ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  },
);
