// Reading source code: real git, against a small repository made for the test.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizePath, parseRemote, SourceReader, type GitRunner, type SourceRef } from "../src/knowledge/sources.js";

let tmp: string;
let repoUrl: string;
let revision: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "core.autocrlf=false", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

beforeAll(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "universe-sources-"));
  const work = path.join(tmp, "repo");
  const file = (rel: string, content: string | Buffer) => {
    mkdirSync(path.dirname(path.join(work, rel)), { recursive: true });
    writeFileSync(path.join(work, rel), content);
  };
  mkdirSync(work);
  git(work, "init", "--quiet");
  file("src/charge.js", Array.from({ length: 1000 }, (_, i) => `const line${i + 1} = ${i + 1};`).join("\n") + "\n");
  file("src/server.js", "export const port = 8080;\n");
  file(".env", "PAYMENT_KEY=real-looking-secret\n");
  file(".env.example", "PAYMENT_KEY=\n");
  file("deploy/tls/server.pem", "-----BEGIN PRIVATE KEY-----\n");
  file("config/secrets/token.txt", "token\n");
  file("docs/notes.md", "# Notes\n");
  file("assets/big.txt", "x".repeat(1024 * 1024 + 10));
  file("assets/blob.dat", Buffer.from([0x50, 0x4b, 0x00, 0x01, 0x02]));
  git(work, "add", "-A");
  // A symbolic link, made without the file system (works on Windows too).
  const target = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: work, input: ".env", encoding: "utf8" }).trim();
  git(work, "update-index", "--add", "--cacheinfo", `120000,${target},src/config-link`);
  git(work, "commit", "--quiet", "-m", "test repository");
  revision = git(work, "rev-parse", "HEAD");
  repoUrl = pathToFileURL(work).href;
});

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function reader(options: Partial<ConstructorParameters<typeof SourceReader>[0]> = {}) {
  return new SourceReader({
    cacheDir: path.join(tmp, `cache-${Math.random().toString(36).slice(2)}`),
    gitHome: null,
    allowedHosts: null,
    allowFileRemotesForTests: true,
    ...options,
  });
}

const source = (over: Partial<SourceRef> = {}): SourceRef => ({
  id: "shop",
  from: repoUrl,
  revision,
  kind: "git",
  excludes: [],
  ...over,
});

async function reason(r: SourceReader, s: SourceRef, p: string): Promise<string> {
  const result = await r.read(s, { path: p });
  if (result.ok) throw new Error(`expected ${p} to be refused`);
  return result.reason;
}

describe("SourceReader", () => {
  it("reads numbered lines at the pinned revision", async () => {
    const result = await reader().read(source(), { path: "src/charge.js", startLine: 61, endLine: 85 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.file).toMatchObject({ sourceId: "shop", path: "src/charge.js", revision, startLine: 61, endLine: 85, totalLines: 1000 });
    expect(result.file.text.split("\n")[0]).toBe("61| const line61 = 61;");
    expect(result.file.text.trim().split("\n")).toHaveLength(25);
    // file:// repos have no web page to link to.
    expect(result.file.url).toBeNull();
  });

  it("caps how many lines one read returns", async () => {
    const result = await reader().read(source(), { path: "./src//charge.js" });
    expect(result.ok && [result.file.path, result.file.startLine, result.file.endLine]).toEqual(["src/charge.js", 1, 400]);
    const tail = await reader().read(source(), { path: "src/charge.js", startLine: 990, endLine: 2000 });
    expect(tail.ok && [tail.file.startLine, tail.file.endLine]).toEqual([990, 1000]);
    expect(await reason(reader(), source(), "src/server.js").catch(() => "ok")).toBe("ok");
  });

  it("refuses paths that leave the repository", () => {
    for (const p of ["../etc/passwd", "src/../../x", "/etc/passwd", "C:/Windows/win.ini", "src\\charge.js", "--output=x", "", "a\u0000b"]) {
      expect(typeof normalizePath(p), p).toBe("object");
    }
    expect(normalizePath("./src//a.js")).toBe("src/a.js");
  });

  it("never reads secrets or other excluded files, but reads example env files", async () => {
    const r = reader();
    expect(await reason(r, source(), ".env")).toMatch(/never read.*\*\*\/\.env/);
    expect(await reason(r, source(), "deploy/tls/server.pem")).toMatch(/never read/);
    expect(await reason(r, source(), "config/secrets/token.txt")).toMatch(/never read/);
    expect((await r.read(source(), { path: ".env.example" })).ok).toBe(true);
    // A T0 can add excludes, for the whole project or one source.
    expect(await reason(r, source({ excludes: ["docs/"] }), "docs/notes.md")).toMatch(/matches docs\//);
  });

  it("refuses symbolic links, folders, binary, large and missing files", async () => {
    const r = reader();
    expect(await reason(r, source(), "src/config-link")).toMatch(/symbolic link/);
    expect(await reason(r, source(), "src")).toMatch(/is a folder\. It holds: charge\.js, config-link, server\.js/);
    expect(await reason(r, source(), "assets/blob.dat")).toMatch(/binary/);
    expect(await reason(r, source(), "assets/big.txt")).toMatch(/too large/);
    expect(await reason(r, source(), "src/nope.js")).toMatch(/there's no src\/nope\.js/);
  });

  it("refuses remotes it shouldn't fetch", async () => {
    const strict = reader({ allowFileRemotesForTests: false });
    expect(await reason(strict, source(), "src/server.js")).toMatch(/only https:\/\/ and ssh|file URLs aren't allowed/);
    for (const [from, why] of [
      ["ext::sh -c touch% /tmp/pwned", /remote helpers/],
      ["C:/repos/shop", /only https|isn't a valid/],
      ["/srv/repos/shop.git", /only https/],
      ["http://git.example.com/shop.git", /http URLs aren't allowed/],
      ["https://user:pass@git.example.com/shop.git", /credentials in URLs/],
      ["-uhttps://x/y", /isn't a valid git URL/],
    ] as const) {
      expect(await reason(strict, source({ from }), "src/server.js"), from).toMatch(why);
    }
    const allowlisted = reader({ allowedHosts: ["github.com"] });
    expect(await reason(allowlisted, source({ from: "https://git.example.com/shop.git" }), "a.js")).toMatch(/isn't allowed to fetch from/);
    expect(await reason(reader(), source({ kind: "local-git" }), "a.js")).toMatch(/isn't a git repository universe can fetch/);
    expect(await reason(reader(), source({ revision: "sha256:abc" }), "a.js")).toMatch(/revision .* isn't known/);
  });

  it("says when a revision can't be found", async () => {
    const missing = "0123456789abcdef0123456789abcdef01234567";
    expect(await reason(reader(), source({ revision: missing }), "src/server.js")).toMatch(/couldn't be fetched/);
  });

  it("answers while a slow clone carries on in the background", async () => {
    let release!: () => void;
    const slow: GitRunner = (args) =>
      args[0] === "clone" ? new Promise((resolve) => (release = () => resolve(Buffer.alloc(0)))) : Promise.reject(new Error("no"));
    const r = reader({ git: slow, readTimeoutMs: 50 });
    expect(await reason(r, source({ from: "https://git.example.com/shop.git" }), "a.js")).toMatch(/still being fetched/);
    release();
  });

  it("runs git with argument lists that end options before URLs and paths", async () => {
    const calls: (readonly string[])[] = [];
    const recording: GitRunner = (args, opts) => {
      calls.push(args);
      expect(opts.env.GIT_TERMINAL_PROMPT).toBe("0");
      expect(opts.env.GIT_ALLOW_PROTOCOL).toBe("file:https:ssh");
      return execFileSync("git", args, { env: opts.env, encoding: "buffer", maxBuffer: opts.maxBytes }) as unknown as Promise<Buffer>;
    };
    const r = reader({ git: async (args, opts) => recording(args, opts) });
    expect((await r.read(source(), { path: "src/server.js" })).ok).toBe(true);
    const clone = calls.find((a) => a[0] === "clone")!;
    expect(clone.slice(0, 6)).toEqual(["clone", "--bare", "--filter=blob:none", "--no-tags", "--quiet", "--"]);
    const lsTree = calls.find((a) => a.includes("ls-tree"))!;
    expect(lsTree.slice(-2)).toEqual(["--", "src/server.js"]);
  });
});

describe("parseRemote", () => {
  it("accepts https and ssh remotes, with a cache folder per repo", () => {
    expect(parseRemote("https://github.com/GoogleCloudPlatform/microservices-demo.git", false)).toEqual({
      url: "https://github.com/GoogleCloudPlatform/microservices-demo.git",
      host: "github.com",
      cachePath: ["github.com", "GoogleCloudPlatform", "microservices-demo.git"],
    });
    expect(parseRemote("git@gitlab.example.com:team/app.git", false)).toMatchObject({ host: "gitlab.example.com", cachePath: ["gitlab.example.com", "team", "app.git"] });
    expect(parseRemote("ssh://git@git.example.com:7999/shop/../api.git", false)).toMatchObject({ host: "git.example.com" });
    expect((parseRemote("ssh://git@git.example.com/a/../../b.git", false) as { cachePath: string[] }).cachePath).not.toContain("..");
  });
});
