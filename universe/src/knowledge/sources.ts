// Reading the projects' source code, for the read_source tool.
//
// Universe keeps its own cache of each source repo: a bare, partial clone
// (`--bare --filter=blob:none`), so there is no working tree, nothing from a
// repo is ever run, and file contents are fetched only when read. Files are
// read with `git cat-file` at the exact revision the knowledge base was built
// from, so the agent sees the code its knowledge describes.
//
// Hardening:
// - git runs through execFile with an argument list, never a shell, and
//   options end with `--` before any URL or path;
// - only https:// and ssh remotes; never file://, ext:: or local paths, and
//   an optional allowlist of hosts;
// - no prompts, no system git config, and a HOME of universe's own, which
//   holds credentials only if the admin mounted some (UNIVERSE_GIT_HOME);
// - paths are normalized: no `..`, absolute paths or backslashes; symlinks
//   are refused; bigbang's built-in excludes (.env, keys, ...) always apply;
// - sizes, lines and time are capped.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { Excludes } from "./excludes.js";
import { sourceFileUrl } from "./source-urls.js";
import type { ProjectContext } from "./store.js";

export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_LINES = 400;
const MAX_TEXT_CHARS = 40_000;
const FAILURE_COOLDOWN_MS = 5 * 60 * 1000;

/** Runs git with an argument list. Throws GitError when git fails. */
export type GitRunner = (
  args: readonly string[],
  options: { env: NodeJS.ProcessEnv; timeoutMs: number; maxBytes: number },
) => Promise<Buffer>;

export class GitError extends Error {
  constructor(
    message: string,
    readonly timedOut: boolean,
  ) {
    super(message);
  }
}

export const execGit: GitRunner = (args, { env, timeoutMs, maxBytes }) =>
  new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { env, timeout: timeoutMs, maxBuffer: maxBytes, encoding: "buffer", windowsHide: true, shell: false },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const timedOut = (err as { killed?: boolean }).killed === true;
        const detail = stderr.toString("utf8").trim().split("\n").at(-1) ?? "";
        reject(new GitError(timedOut ? "git took too long" : detail || err.message, timedOut));
      },
    );
  });

/** A source as the snapshot recorded it. */
export interface SourceRef {
  id: string;
  from: string | null;
  revision: string | null;
  /** state.json's kind: only git sources can be fetched. */
  kind: string | null;
  /** The source's own exclude globs from T0, plus T0 safety.exclude. */
  excludes: readonly string[];
}

export interface SourceFile {
  sourceId: string;
  path: string;
  revision: string;
  startLine: number;
  endLine: number;
  totalLines: number;
  /** The lines, each prefixed with its number: "61| …". */
  text: string;
  url: string | null;
}

export type SourceReadResult = { ok: true; file: SourceFile } | { ok: false; reason: string };

export interface SourceReaderOptions {
  /** Where the bare clones live, e.g. <data dir>/sources. */
  cacheDir: string;
  /** HOME for git: a mounted folder with credentials (a .gitconfig credential helper, .ssh). Null: an empty one. */
  gitHome: string | null;
  /** Hosts universe may fetch from; null allows any. */
  allowedHosts: readonly string[] | null;
  cloneTimeoutMs?: number;
  readTimeoutMs?: number;
  git?: GitRunner;
  logError?: (err: unknown) => void;
  /** Tests only: accept file:// remotes. Configuration can't set this. */
  allowFileRemotesForTests?: boolean;
}

interface Remote {
  url: string;
  host: string;
  dir: string;
}

export class SourceReader {
  private readonly git: GitRunner;
  private readonly env: NodeJS.ProcessEnv;
  private readonly home: string;
  private readonly cloneTimeoutMs: number;
  private readonly readTimeoutMs: number;
  /** Clones and fetches in progress, by cache folder. */
  private readonly inFlight = new Map<string, Promise<void>>();
  /** Recent failures, by cache folder, so a broken remote isn't retried on every read. */
  private readonly failures = new Map<string, { at: number; reason: string }>();

  constructor(private readonly options: SourceReaderOptions) {
    this.git = options.git ?? execGit;
    this.cloneTimeoutMs = options.cloneTimeoutMs ?? 60_000;
    this.readTimeoutMs = options.readTimeoutMs ?? 15_000;
    this.home = options.gitHome ?? path.join(options.cacheDir, ".git-home");
    this.env = gitEnvironment(this.home, options.allowFileRemotesForTests === true);
  }

  /** Starts fetching a source in the background, so the first read is quick. */
  prefetch(source: SourceRef): void {
    const remote = this.remoteFor(source);
    if (typeof remote === "string" || !source.revision || !isRevision(source.revision)) return;
    this.ensure(remote, source.revision).catch((err: unknown) => this.options.logError?.(err));
  }

  async read(source: SourceRef, request: { path: string; startLine?: number; endLine?: number }): Promise<SourceReadResult> {
    const filePath = normalizePath(request.path);
    if (typeof filePath !== "string") return fail(filePath.reason);
    const excludedBy = new Excludes(source.excludes).match(filePath);
    if (excludedBy) return fail(`${filePath} is never read (it matches ${excludedBy}): files like it can hold secrets or aren't source code.`);

    const remote = this.remoteFor(source);
    if (typeof remote === "string") return fail(remote);
    const revision = source.revision;
    if (!revision || !isRevision(revision)) return fail(`the revision of ${source.id} isn't known, so its code can't be read.`);

    const ready = await withDeadline(this.ensure(remote, revision), this.readTimeoutMs);
    if (ready === "timeout") return fail(`${source.id} is still being fetched. Try again in a minute, or answer from the knowledge base.`);
    if (ready instanceof Error) return fail(`${source.id} couldn't be fetched (${ready.message}). Answer from the knowledge base.`);

    try {
      return await this.readFile(remote, source, revision, filePath, request);
    } catch (err) {
      this.options.logError?.(err);
      return fail(`reading ${filePath} failed${err instanceof GitError && err.timedOut ? " (it took too long)" : ""}.`);
    }
  }

  private async readFile(
    remote: Remote,
    source: SourceRef,
    revision: string,
    filePath: string,
    request: { startLine?: number; endLine?: number },
  ): Promise<SourceReadResult> {
    const run = (args: string[], maxBytes = 64 * 1024) =>
      this.git(["-C", remote.dir, ...args], { env: this.env, timeoutMs: this.readTimeoutMs, maxBytes });

    // "<mode> <type> <object>\t<path>", or nothing when there's no such path.
    const entry = (await run(["ls-tree", "-z", "--full-tree", revision, "--", filePath])).toString("utf8").split("\0")[0] ?? "";
    const m = entry.match(/^(\d+) (\w+) ([0-9a-f]+)\t/);
    if (!m) return fail(`there's no ${filePath} in ${source.id} at ${revision.slice(0, 12)}.`);
    const [, mode, type, object] = m as unknown as [string, string, string, string];
    if (mode === "120000") return fail(`${filePath} is a symbolic link; links aren't followed.`);
    if (type === "tree") {
      const names = (await run(["ls-tree", "-z", "--name-only", revision, "--", `${filePath}/`]))
        .toString("utf8")
        .split("\0")
        .filter(Boolean)
        .map((n) => n.slice(filePath.length + 1));
      return fail(`${filePath} is a folder. It holds: ${names.slice(0, 100).join(", ")}${names.length > 100 ? ", …" : ""}`);
    }
    if (type !== "blob") return fail(`${filePath} isn't a file (it's a ${type}).`);

    const size = Number((await run(["cat-file", "-s", object])).toString("utf8").trim());
    if (size > MAX_FILE_BYTES) return fail(`${filePath} is too large to read (${Math.round(size / 1024)} KB).`);
    const content = await run(["cat-file", "blob", object], MAX_FILE_BYTES + 1024);
    if (content.subarray(0, 8000).includes(0)) return fail(`${filePath} is a binary file.`);

    const lines = content.toString("utf8").replace(/\r\n/g, "\n").split("\n");
    if (lines.at(-1) === "") lines.pop();
    const total = lines.length;
    const start = Math.max(1, request.startLine ?? 1);
    if (start > Math.max(total, 1)) return fail(`${filePath} has only ${total} lines.`);
    let end = Math.min(total, request.endLine ?? start + MAX_LINES - 1, start + MAX_LINES - 1);
    if (end < start) end = start;

    let text = "";
    for (let n = start; n <= end; n++) {
      const line = `${n}| ${lines[n - 1] ?? ""}\n`;
      if (text.length + line.length > MAX_TEXT_CHARS) {
        end = n - 1;
        break;
      }
      text += line;
    }
    if (end < start) return fail(`line ${start} of ${filePath} is too long to show.`);

    return {
      ok: true,
      file: {
        sourceId: source.id,
        path: filePath,
        revision,
        startLine: start,
        endLine: end,
        totalLines: total,
        text,
        url: sourceFileUrl(source.from, revision, filePath, { start, end }),
      },
    };
  }

  /** The remote to fetch and its cache folder, or why the source can't be read. */
  private remoteFor(source: SourceRef): Remote | string {
    if (source.kind && source.kind !== "git") {
      return `${source.id} isn't a git repository universe can fetch (bigbang read it as "${source.kind}"). Answer from the knowledge base.`;
    }
    if (!source.from) return `universe doesn't know where ${source.id} lives. Answer from the knowledge base.`;
    const remote = parseRemote(source.from, this.options.allowFileRemotesForTests === true);
    if (typeof remote === "string") return `${source.id} can't be fetched: ${remote}. Answer from the knowledge base.`;
    const allowed = this.options.allowedHosts;
    if (allowed && remote.host !== "" && !allowed.some((h) => h.toLowerCase() === remote.host)) {
      return `${source.id} is on ${remote.host}, which universe isn't allowed to fetch from (UNIVERSE_GIT_ALLOWED_HOSTS).`;
    }
    return { url: remote.url, host: remote.host, dir: path.join(this.options.cacheDir, ...remote.cachePath) };
  }

  /** Makes sure the cache has `revision`: clones on first use, fetches when the revision is new. */
  private ensure(remote: Remote, revision: string): Promise<void> {
    const key = remote.dir;
    const failed = this.failures.get(key);
    if (failed && Date.now() - failed.at < FAILURE_COOLDOWN_MS) return Promise.reject(new GitError(failed.reason, false));

    const previous = this.inFlight.get(key) ?? Promise.resolve();
    const next = previous
      .catch(() => {})
      .then(() => this.fetchRevision(remote, revision))
      .then(
        () => {
          this.failures.delete(key);
        },
        (err: unknown) => {
          const reason = err instanceof Error ? err.message.slice(0, 200) : "git failed";
          this.failures.set(key, { at: Date.now(), reason });
          throw new GitError(reason, err instanceof GitError && err.timedOut);
        },
      )
      .finally(() => {
        if (this.inFlight.get(key) === next) this.inFlight.delete(key);
      });
    this.inFlight.set(key, next);
    return next;
  }

  private async fetchRevision(remote: Remote, revision: string): Promise<void> {
    const opts = { env: this.env, timeoutMs: this.cloneTimeoutMs, maxBytes: 1024 * 1024 };
    mkdirSync(this.home, { recursive: true });
    if (!existsSync(remote.dir)) {
      // Clone next to the final folder, then move it into place: a failed clone leaves nothing half-made.
      mkdirSync(path.dirname(remote.dir), { recursive: true });
      const temp = `${remote.dir}.tmp-${process.pid}-${Date.now()}`;
      try {
        await this.git(["clone", "--bare", "--filter=blob:none", "--no-tags", "--quiet", "--", remote.url, temp], opts);
        renameSync(temp, remote.dir);
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    }
    if (await this.hasCommit(remote.dir, revision)) return;
    await this.git(["-C", remote.dir, "fetch", "--quiet", "--no-tags", "--filter=blob:none", "origin", revision], opts);
    if (!(await this.hasCommit(remote.dir, revision))) throw new GitError(`revision ${revision.slice(0, 12)} isn't in the repository`, false);
  }

  private async hasCommit(dir: string, revision: string): Promise<boolean> {
    try {
      await this.git(["-C", dir, "cat-file", "-e", `${revision}^{commit}`], { env: this.env, timeoutMs: this.readTimeoutMs, maxBytes: 1024 });
      return true;
    } catch {
      return false;
    }
  }
}

/** A snapshot's sources, with the excludes its T0 adds for each. */
export function sourcesOf(context: ProjectContext): SourceRef[] {
  return context.freshness.sources.map((s) => ({
    id: s.id,
    from: s.from,
    revision: s.revision,
    kind: s.kind,
    excludes: [...context.hints.excludes, ...(context.hints.sources[s.id]?.excludes ?? [])],
  }));
}

function fail(reason: string): SourceReadResult {
  return { ok: false, reason };
}

function isRevision(revision: string): boolean {
  return /^[0-9a-f]{7,64}$/i.test(revision);
}

/** A repo-relative path with forward slashes, or why it isn't acceptable. */
export function normalizePath(input: string): string | { reason: string } {
  const p = input.trim();
  if (!p) return { reason: "give a file path inside the repository." };
  if (p.length > 1024) return { reason: "that path is too long." };
  if (/[\u0000-\u001f]/.test(p)) return { reason: "that path has control characters." };
  if (p.includes("\\")) return { reason: "use forward slashes in paths." };
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p)) return { reason: "give a path inside the repository, not an absolute one." };
  const parts = p.split("/").filter((s) => s !== "" && s !== ".");
  if (parts.some((s) => s === "..")) return { reason: "paths can't go up out of the repository (..)." };
  if (parts.length === 0) return { reason: "give a file path inside the repository." };
  if (parts[0]!.startsWith("-")) return { reason: "that path isn't valid." };
  return parts.join("/");
}

/** Checks a clone URL and works out its cache folder. A string result is why it's refused. */
export function parseRemote(from: string, allowFile: boolean): { url: string; host: string; cachePath: string[] } | string {
  const url = from.trim();
  if (/^[A-Za-z][A-Za-z0-9+.-]*::/.test(url)) return "remote helpers (such as ext::) aren't allowed";
  if (!url || /[\s\u0000-\u001f]/.test(url) || url.startsWith("-")) return "its address isn't a valid git URL";

  if (allowFile && url.startsWith("file://")) {
    const digest = createHash("sha256").update(url).digest("hex").slice(0, 16);
    return { url, host: "", cachePath: ["_local", `${digest}.git`] };
  }

  const scp = url.match(/^(?:([A-Za-z0-9._-]+)@)?([A-Za-z0-9.-]+):(?!\/\/)([^:]+)$/);
  if (scp && !/^[A-Za-z]$/.test(scp[2]!)) {
    return { url, host: scp[2]!.toLowerCase(), cachePath: cachePathFor(scp[2]!, scp[3]!) };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "only https:// and ssh git URLs are allowed, not local paths";
  }
  if (parsed.protocol === "https:") {
    if (parsed.password || parsed.username) return "credentials in URLs aren't used; mount them instead (see universe's README)";
  } else if (parsed.protocol !== "ssh:") {
    return `${parsed.protocol.replace(/:$/, "")} URLs aren't allowed; only https:// and ssh`;
  }
  if (!parsed.hostname) return "its address has no host";
  return { url, host: parsed.hostname.toLowerCase(), cachePath: cachePathFor(parsed.hostname, parsed.pathname) };
}

function cachePathFor(host: string, repoPath: string): string[] {
  const safe = (s: string) => (s.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+$/, "_") || "_");
  const parts = repoPath.replace(/\.git\/?$/, "").split("/").filter(Boolean).map(safe);
  if (parts.length === 0) parts.push("_");
  parts[parts.length - 1] = `${parts.at(-1)}.git`;
  return [safe(host.toLowerCase()), ...parts];
}

/** git's environment: nothing from the user's own git setup, no prompts, only the allowed protocols. */
function gitEnvironment(home: string, allowFile: boolean): NodeJS.ProcessEnv {
  const passThrough = [
    "PATH",
    "Path",
    "SystemRoot",
    "SYSTEMROOT",
    "WINDIR",
    "TEMP",
    "TMP",
    "TMPDIR",
    // Corporate networks: proxies and certificate authorities.
    "HTTPS_PROXY",
    "https_proxy",
    "HTTP_PROXY",
    "http_proxy",
    "NO_PROXY",
    "no_proxy",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "GIT_SSL_CAINFO",
  ];
  const env: NodeJS.ProcessEnv = {};
  for (const key of passThrough) if (process.env[key] !== undefined) env[key] = process.env[key];
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: path.join(home, ".config"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_ALLOW_PROTOCOL: allowFile ? "file:https:ssh" : "https:ssh",
    // Fail rather than ask about unknown SSH hosts: add them to the mounted known_hosts.
    GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o StrictHostKeyChecking=yes",
  };
}

/**
 * Waits for `p` at most `ms`: its error, "timeout", or undefined when it
 * succeeded. `p` carries on after a timeout; a late failure is absorbed here.
 */
async function withDeadline(p: Promise<void>, ms: number): Promise<Error | "timeout" | undefined> {
  const settled = p.then(
    () => undefined,
    (err: unknown) => (err instanceof Error ? err : new Error(String(err))),
  );
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ms);
  });
  try {
    return await Promise.race([settled, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
