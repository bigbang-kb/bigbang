#!/usr/bin/env node
// bigbang-kb: installs the /bigbang and /gravity skills into a hub folder, and
// publishes knowledge bases to a universe (announce).
// No dependencies. It never runs bigbang itself.
"use strict";

const fs = require("fs");
const path = require("path");
const readline = require("readline");

const { announce } = require("./announce");
const PKG = require("../package.json");
const SKILLS_SRC = path.join(__dirname, "..", "skills");
const SKILLS = ["bigbang", "gravity"];

// Where each AI tool looks for project skills. Keep in step with
// skills/bigbang/references/install.md.
const TOOLS = {
  claude: { name: "Claude Code", folder: ".claude/skills" },
  copilot: { name: "GitHub Copilot", folder: ".github/skills" },
  codex: { name: "OpenAI Codex", folder: ".agents/skills" },
  cursor: { name: "Cursor", folder: ".cursor/skills" },
  gemini: { name: "Gemini CLI", folder: ".gemini/skills" },
};

// The starting points /bigbang init accepts. Keep in step with
// skills/bigbang/references/init.md.
const INIT_EXAMPLES = `  /bigbang init <wiki-page-url>                   your project's wiki page
  /bigbang init https://github.com/<org>/<repo>   one repository
  /bigbang init https://github.com/<org>          all repositories of an org or project
  /bigbang init <folder>                          code already on your machine`;

const HELP = `bigbang-kb ${PKG.version}: install the bigbang and gravity skills

Usage:
  npx bigbang-kb init [options]     set up a hub folder with both skills
  npx bigbang-kb update [options]   replace the installed skills with this version
  npx bigbang-kb announce <project>... | --all [options]
                                    publish knowledge bases to a universe
  npx bigbang-kb --version
  npx bigbang-kb --help

Options:
  --tool <name>   ${Object.keys(TOOLS).join(", ")}
                  (default: detected from the folder, else asked, else claude)
  --dir <path>    the hub folder (default: the current folder; announce also
                  looks in the folders above it)
  --force         init: replace skills that are already installed
  --all           announce: every project in the hub
  --withdraw      announce: tell the universe the project is gone
  --url <url>     announce: the universe (default: BIGBANG_UNIVERSE_URL, else
                  one running on this machine; none found means nothing is sent)
  --quiet         announce: print errors only

/bigbang and /gravity run announce for you at the end of a run. In CI, set
BIGBANG_UNIVERSE_URL and BIGBANG_UNIVERSE_TOKEN.

A hub is the folder that holds your projects' T0.yaml files, knowledge bases
and project skills (projects/<name>/). Open your AI tool there and start from
whatever describes your project best:
${INIT_EXAMPLES}

Docs: ${PKG.homepage}`;

function fail(msg) {
  console.error(`bigbang-kb: ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = {
    cmd: null,
    args: [],
    tool: null,
    dir: process.cwd(),
    force: false,
    all: false,
    withdraw: false,
    url: null,
    quiet: false,
  };
  const valued = { "--tool": "tool", "--dir": "dir", "--url": "url" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.match(/^(--[a-z]+)=(.*)$/);
    if (a === "--help" || a === "-h") opts.cmd = "help";
    else if (a === "--version" || a === "-v") opts.cmd = "version";
    else if (a === "--force") opts.force = true;
    else if (a === "--all") opts.all = true;
    else if (a === "--withdraw") opts.withdraw = true;
    else if (a === "--quiet") opts.quiet = true;
    else if (valued[a]) {
      const v = argv[++i];
      if (!v) fail(`${a} needs a value`);
      opts[valued[a]] = v;
    } else if (eq && valued[eq[1]]) opts[valued[eq[1]]] = eq[2];
    else if (!a.startsWith("-") && !opts.cmd) opts.cmd = a;
    else if (!a.startsWith("-") && opts.cmd === "announce") opts.args.push(a);
    else fail(`unknown argument: ${a}\n\n${HELP}`);
  }
  if (opts.tool) opts.tool = opts.tool.toLowerCase();
  opts.dir = path.resolve(opts.dir);
  if (opts.tool && !TOOLS[opts.tool]) {
    fail(`unknown tool "${opts.tool}". Use one of: ${Object.keys(TOOLS).join(", ")}`);
  }
  return opts;
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

// The skill's name from its SKILL.md frontmatter, or null.
function skillName(dir) {
  try {
    const text = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8");
    const m = text.match(/^---\r?\n[\s\S]*?^name:\s*["']?([\w-]+)/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function installedTools(dir) {
  return Object.keys(TOOLS).filter((t) =>
    SKILLS.some((s) => skillName(path.join(dir, TOOLS[t].folder, s)) === s)
  );
}

function detectTools(dir) {
  // A tool counts as present if its config folder exists. For Copilot, .github/
  // alone is too common (workflows), so require .github/skills/.
  const present = [];
  if (fs.existsSync(path.join(dir, ".claude"))) present.push("claude");
  if (fs.existsSync(path.join(dir, ".github", "skills"))) present.push("copilot");
  if (fs.existsSync(path.join(dir, ".agents"))) present.push("codex");
  if (fs.existsSync(path.join(dir, ".cursor"))) present.push("cursor");
  if (fs.existsSync(path.join(dir, ".gemini"))) present.push("gemini");
  return present;
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a.trim()); }));
}

async function chooseTool(opts) {
  if (opts.tool) return opts.tool;
  const found = detectTools(opts.dir);
  if (found.length === 1) {
    console.log(`Found ${TOOLS[found[0]].name} settings in this folder; installing for it (--tool to change).`);
    return found[0];
  }
  if (!process.stdin.isTTY) {
    console.log("No single AI tool detected; installing for Claude Code (--tool to change).");
    return "claude";
  }
  const keys = Object.keys(TOOLS);
  console.log("Which AI tool will you use bigbang in?");
  keys.forEach((k, i) => console.log(`  ${i + 1}. ${TOOLS[k].name}  (${TOOLS[k].folder}/)`));
  const answer = await ask("Number [1]: ");
  const n = answer === "" ? 1 : Number(answer);
  if (!Number.isInteger(n) || n < 1 || n > keys.length) fail("no tool chosen");
  return keys[n - 1];
}

async function init(opts) {
  fs.mkdirSync(opts.dir, { recursive: true });
  const tool = await chooseTool(opts);
  const target = path.join(opts.dir, TOOLS[tool].folder);

  for (const s of SKILLS) {
    const dest = path.join(target, s);
    if (fs.existsSync(dest)) {
      if (skillName(dest) !== s) {
        fail(`${dest} exists and isn't the ${s} skill. Move it away first.`);
      }
      if (!opts.force) {
        fail(`${s} is already installed in ${TOOLS[tool].folder}/. Run "npx bigbang-kb update" to replace it.`);
      }
    }
  }
  for (const s of SKILLS) {
    const dest = path.join(target, s);
    fs.rmSync(dest, { recursive: true, force: true });
    copyDir(path.join(SKILLS_SRC, s), dest);
  }

  fs.mkdirSync(path.join(opts.dir, "projects"), { recursive: true });
  const attrs = path.join(opts.dir, ".gitattributes");
  if (!fs.existsSync(attrs)) {
    fs.writeFileSync(attrs, "# Keep LF line endings: knowledge base page hashes are computed over LF text.\n* text=auto eol=lf\n");
  }

  const rel = path.relative(process.cwd(), opts.dir) || ".";
  console.log(`
Installed bigbang ${PKG.version} for ${TOOLS[tool].name}:
  ${path.join(rel, TOOLS[tool].folder, "bigbang")}
  ${path.join(rel, TOOLS[tool].folder, "gravity")}
  ${path.join(rel, "projects")}   your projects go here

Next: open ${TOOLS[tool].name} in ${rel === "." ? "this folder" : rel} and start from
whatever describes your project best:
${INIT_EXAMPLES}

That drafts a T0.yaml for you to check. Then build the knowledge base:
  /bigbang <name>`);
}

function update(opts) {
  const tools = opts.tool ? [opts.tool] : installedTools(opts.dir);
  if (tools.length === 0) {
    fail(`no installed bigbang skills found in ${opts.dir}. Run "npx bigbang-kb init" first, or pass --dir.`);
  }
  for (const tool of tools) {
    const target = path.join(opts.dir, TOOLS[tool].folder);
    for (const s of SKILLS) {
      const dest = path.join(target, s);
      if (fs.existsSync(dest) && skillName(dest) !== s) {
        fail(`${dest} isn't the ${s} skill; not touching it.`);
      }
      fs.rmSync(dest, { recursive: true, force: true });
      copyDir(path.join(SKILLS_SRC, s), dest);
    }
    console.log(`Updated bigbang and gravity to ${PKG.version} in ${TOOLS[tool].folder}/ (${TOOLS[tool].name}).`);
  }
  console.log("Your projects, knowledge bases and project skills were not changed.");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  switch (opts.cmd) {
    case "init": return init(opts);
    case "update": return update(opts);
    case "announce":
      process.exitCode = await announce({
        dir: opts.dir,
        slugs: opts.args,
        all: opts.all,
        withdraw: opts.withdraw,
        url: opts.url,
        quiet: opts.quiet,
        version: PKG.version,
        env: process.env,
      });
      return;
    case "version": return console.log(PKG.version);
    case "help": case null: return console.log(HELP);
    default: fail(`unknown command "${opts.cmd}"\n\n${HELP}`);
  }
}

main().catch((e) => fail(e.message));
