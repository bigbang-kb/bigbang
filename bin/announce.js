// bigbang-kb announce: publishes a project's knowledge base to a universe.
//
// The publication bundle (format bigbang.publication/v1) carries everything a
// universe needs to host the project's agent: the T0 text, manifest, state,
// every knowledge base page and the project skill's context. The universe never
// reads the hub itself. Contract: universe/src/schema/publication.v1.json.
//
// No dependencies, Node 18+: only built-in modules.
"use strict";

const fs = require("fs");
const http = require("http");
const https = require("https");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { execFileSync } = require("child_process");

const FORMAT = "bigbang.publication/v1";
const LOCAL_UNIVERSE = "http://127.0.0.1:4100";
const UNIVERSE_SERVICE = "bigbang-universe";

// Keep in step with universe/src/knowledge/publication.ts.
const LIMITS = {
  bundleBytes: 50 * 1024 * 1024,
  pageBytes: 2 * 1024 * 1024,
  pages: 5000,
};

const PROBE_TIMEOUT_MS = 1000;
const SEND_TIMEOUT_MS = 60000;

// Exit codes: 0 published or no universe, 1 a problem in the hub, 2 the universe refused.
const EXIT = { ok: 0, local: 1, remote: 2 };

class AnnounceError extends Error {
  constructor(message, exitCode) {
    super(message);
    this.exitCode = exitCode;
  }
}

// ---------------------------------------------------------------------------
// The hub

/** The nearest folder at or above `start` that holds `projects/`, or null. */
function findHub(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (isDir(path.join(dir, "projects"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Slugs of every project in the hub that has a T0.yaml. */
function listProjects(hub) {
  const root = path.join(hub, "projects");
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(root, e.name, "T0.yaml")))
    .map((e) => e.name)
    .sort();
}

/**
 * Who the hub is: its normalized git remote, or a local id when it has none.
 * One universe serves one hub, and uses this id to tell hubs apart.
 */
function hubIdentity(hub, slug) {
  const git = (...args) =>
    execFileSync("git", ["-C", hub, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 10000,
    }).trim();

  let remote = null;
  let commit = null;
  let dirty = false;
  try {
    commit = git("rev-parse", "HEAD");
    dirty = git("status", "--porcelain", "--", `projects/${slug}`) !== "";
    remote = git("config", "--get", "remote.origin.url") || null;
  } catch {
    // Not a git repository, no commits yet, or no remote: fall through.
  }
  const id = remote ? normalizeRemote(remote) : `local:${os.hostname()}:${toPosix(path.resolve(hub))}`;
  return { id, remote: remote ? stripCredentials(remote) : null, commit, dirty };
}

/** github.com/org/repo for https, ssh and scp-style remotes. */
function normalizeRemote(remote) {
  let r = stripCredentials(remote.trim());
  const scp = r.match(/^[\w.-]+@([^:/]+):(.+)$/); // git@host:org/repo.git
  if (scp) r = `${scp[1]}/${scp[2]}`;
  r = r.replace(/^[a-z+]+:\/\//i, "").replace(/^[^@/]+@/, "");
  return r.replace(/\.git$/i, "").replace(/\/+$/, "").toLowerCase();
}

function stripCredentials(url) {
  return url.replace(/^([a-z+]+:\/\/)[^@/]+@/i, "$1");
}

// ---------------------------------------------------------------------------
// The bundle

function buildPublication(hub, slug, version) {
  const dir = path.join(hub, "projects", slug);
  const t0Path = path.join(dir, "T0.yaml");
  const manifestPath = path.join(dir, "knowledgebase", "manifest.json");
  const statePath = path.join(dir, ".bigbang", "state.json");

  for (const p of [t0Path, manifestPath, statePath]) {
    if (!fs.existsSync(p)) {
      throw new AnnounceError(`${slug}: ${toPosix(path.relative(hub, p))} not found. Run /bigbang ${slug} first.`, EXIT.local);
    }
  }
  const state = readJson(statePath, slug);
  if (state.status !== "complete") {
    throw new AnnounceError(`${slug}: the last bang didn't finish (state.json status is "${state.status}").`, EXIT.local);
  }
  const manifest = readJson(manifestPath, slug);
  const pages = readPages(path.join(dir, "knowledgebase"), slug);

  const publication = {
    format: FORMAT,
    action: "publish",
    bigbang: { version },
    hub: hubIdentity(hub, slug),
    project: {
      slug,
      name: (manifest.project && manifest.project.name) || slug,
      description: (manifest.project && manifest.project.description) || "",
    },
    t0_yaml: fs.readFileSync(t0Path, "utf8"),
    manifest,
    state,
    context: readSkillContext(path.join(dir, "skills", slug, "SKILL.md")),
    pages,
  };
  return publication;
}

function buildWithdrawal(hub, slug, version) {
  return {
    format: FORMAT,
    action: "withdraw",
    bigbang: { version },
    hub: hubIdentity(hub, slug),
    project: { slug },
  };
}

/** Every knowledgebase/**\/*.md page except the HTML site, as {path, content}. */
function readPages(kbDir, slug) {
  const pages = [];
  const walk = (dir, rel) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!(rel === "" && entry.name === "html")) walk(path.join(dir, entry.name), relPath);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        const full = path.join(dir, entry.name);
        if (fs.statSync(full).size > LIMITS.pageBytes) {
          throw new AnnounceError(`${slug}: page ${relPath} is larger than ${mb(LIMITS.pageBytes)}.`, EXIT.local);
        }
        pages.push({ path: relPath, content: fs.readFileSync(full, "utf8") });
      }
    }
  };
  walk(kbDir, "");
  if (pages.length > LIMITS.pages) {
    throw new AnnounceError(`${slug}: ${pages.length} pages is more than the ${LIMITS.pages} a universe accepts.`, EXIT.local);
  }
  return pages.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/**
 * The "About" section and the "Good questions" list of the generated project
 * skill (headings from skills/bigbang/templates/project-skill.SKILL.md).
 */
function readSkillContext(skillPath) {
  if (!fs.existsSync(skillPath)) return { about: null, good_questions: [] };
  const sections = splitSections(fs.readFileSync(skillPath, "utf8"));
  const about = sections.find((s) => /^About\b/.test(s.heading));
  const questions = sections.find((s) => /^Good questions\b/.test(s.heading));
  return {
    about: about ? about.body.trim() || null : null,
    good_questions: questions
      ? questions.body
          .split(/\r?\n/)
          .map((line) => line.match(/^\s*[-*]\s+(.+?)\s*$/))
          .filter(Boolean)
          .map((m) => m[1])
      : [],
  };
}

/** The `## ` sections of a markdown text, outside fenced code blocks. */
function splitSections(text) {
  const sections = [];
  let current = null;
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const h = !inFence && line.match(/^## (.+?)\s*$/);
    if (h) {
      current = { heading: h[1], body: "" };
      sections.push(current);
    } else if (current) {
      current.body += `${line}\n`;
    }
  }
  return sections;
}

function readJson(file, slug) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new AnnounceError(`${slug}: ${path.basename(file)} isn't valid JSON (${e.message}).`, EXIT.local);
  }
}

// ---------------------------------------------------------------------------
// Talking to the universe

/**
 * Where to publish: --url, else BIGBANG_UNIVERSE_URL, else a universe running
 * on this machine. Null when there is none.
 */
async function findUniverse(urlOption, env) {
  const configured = urlOption || env.BIGBANG_UNIVERSE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  // BIGBANG_LOCAL_UNIVERSE_URL moves the local check, for tests only.
  const local = (env.BIGBANG_LOCAL_UNIVERSE_URL || LOCAL_UNIVERSE).replace(/\/+$/, "");
  try {
    const res = await request("GET", `${local}/api/health`, { timeoutMs: PROBE_TIMEOUT_MS });
    const body = JSON.parse(res.body);
    return res.status === 200 && body.service === UNIVERSE_SERVICE ? local : null;
  } catch {
    return null;
  }
}

async function send(universe, token, payload) {
  const json = JSON.stringify(payload);
  if (Buffer.byteLength(json) > LIMITS.bundleBytes) {
    throw new AnnounceError(`${payload.project.slug}: the publication is larger than ${mb(LIMITS.bundleBytes)}.`, EXIT.local);
  }
  const headers = {
    "content-type": "application/json",
    "content-encoding": "gzip",
  };
  if (token) headers.authorization = `Bearer ${token}`;

  let res;
  try {
    res = await request("POST", `${universe}/api/knowledge/publications`, {
      headers,
      body: zlib.gzipSync(json),
      timeoutMs: SEND_TIMEOUT_MS,
    });
  } catch (e) {
    throw new AnnounceError(`${payload.project.slug}: couldn't reach ${universe} (${e.message}).`, EXIT.remote);
  }
  let body = {};
  try {
    body = JSON.parse(res.body);
  } catch {
    // Non-JSON error page; reported by status below.
  }
  if (res.status < 200 || res.status >= 300) {
    const reason = body.error || `HTTP ${res.status}`;
    const details = Array.isArray(body.details) && body.details.length ? `: ${body.details.join("; ")}` : "";
    throw new AnnounceError(`${payload.project.slug}: ${universe} refused it (${reason}${details}).`, EXIT.remote);
  }
  return body;
}

/** A minimal HTTP(S) client, so the CLI needs no fetch polyfill on Node 18. */
function request(method, url, { headers = {}, body = null, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : u.protocol === "http:" ? http : null;
    if (!lib) return reject(new Error(`unsupported URL ${url}`));
    const req = lib.request(
      u,
      { method, headers: body ? { ...headers, "content-length": body.length } : headers },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
      }
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// The command

/**
 * Runs `announce`. Returns the exit code; prints one line per project.
 * opts: { dir, slugs, all, withdraw, url, quiet, version, env }
 */
async function announce(opts) {
  const log = opts.quiet ? () => {} : (msg) => console.log(msg);
  const hub = findHub(opts.dir);
  if (!hub) {
    console.error(`bigbang-kb: no hub found at or above ${opts.dir} (a hub is the folder that holds projects/).`);
    return EXIT.local;
  }

  let slugs = opts.slugs;
  if (opts.all) {
    if (opts.withdraw) return usageError("--all can't be combined with --withdraw");
    slugs = listProjects(hub);
    if (slugs.length === 0) {
      log("bigbang-kb: no projects in this hub yet.");
      return EXIT.ok;
    }
  }
  if (slugs.length === 0) return usageError("name the project(s) to announce, or use --all");

  const universe = await findUniverse(opts.url, opts.env);
  if (!universe) {
    log("bigbang-kb: no universe found, nothing published (set BIGBANG_UNIVERSE_URL to publish to a shared one).");
    return EXIT.ok;
  }

  let exitCode = EXIT.ok;
  for (const slug of slugs) {
    try {
      const payload = opts.withdraw
        ? buildWithdrawal(hub, slug, opts.version)
        : buildPublication(hub, slug, opts.version);
      const result = await send(universe, opts.env.BIGBANG_UNIVERSE_TOKEN, payload);
      log(describe(slug, universe, result, opts.withdraw));
    } catch (e) {
      if (!(e instanceof AnnounceError)) throw e;
      console.error(`bigbang-kb: ${e.message}`);
      exitCode = Math.max(exitCode, e.exitCode);
    }
  }
  return exitCode;
}

function describe(slug, universe, result, withdraw) {
  const agent = result.agent ? `, agent ${result.agent.status} v${result.agent.version}` : "";
  return `${withdraw ? "withdrew" : "published"} ${slug} → ${universe} (${result.status || "ok"}${agent})`;
}

function usageError(msg) {
  console.error(`bigbang-kb: ${msg}`);
  return EXIT.local;
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function mb(bytes) {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

module.exports = {
  announce,
  // Exported for tests.
  buildPublication,
  buildWithdrawal,
  findHub,
  listProjects,
  normalizeRemote,
  readSkillContext,
  LIMITS,
  FORMAT,
};
