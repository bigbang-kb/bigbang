// git must never run through a shell: a repository URL or path could then
// smuggle in commands. Checked with child_process replaced by a spy.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const calls: { file: string; args: readonly string[]; options: Record<string, unknown> }[] = [];

vi.mock("node:child_process", () => ({
  execFile: (file: string, args: readonly string[], options: Record<string, unknown>, cb: (e: null, out: Buffer, err: Buffer) => void) => {
    calls.push({ file, args, options });
    cb(null, Buffer.from("ok"), Buffer.alloc(0));
  },
  exec: () => {
    throw new Error("exec runs a shell: never use it");
  },
  spawn: () => {
    throw new Error("use execFile");
  },
}));

describe("execGit", () => {
  it("runs git directly, with an argument list and no shell", async () => {
    const { execGit } = await import("../src/knowledge/sources.js");
    const out = await execGit(["ls-tree", "-z", "abc", "--", "a; rm -rf /"], { env: {}, timeoutMs: 1000, maxBytes: 1024 });
    expect(out.toString()).toBe("ok");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.file).toBe("git");
    expect(calls[0]!.args).toEqual(["ls-tree", "-z", "abc", "--", "a; rm -rf /"]);
    expect(calls[0]!.options.shell).toBe(false);
  });

  it("is the only way the source reader starts processes", () => {
    const code = readFileSync(new URL("../src/knowledge/sources.ts", import.meta.url), "utf8");
    expect(code).not.toMatch(/\b(exec|execSync|spawn|spawnSync|execFileSync)\s*\(/);
    expect(code).not.toMatch(/shell:\s*true/);
  });
});
