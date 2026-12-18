// Exclude rules and links to source files.
import { describe, expect, it } from "vitest";
import { checkCitations } from "../src/agents/engine.js";
import { EvidenceRecord } from "../src/agents/evidence.js";
import { Excludes, globToRegExp } from "../src/knowledge/excludes.js";
import { repoWebUrl, sourceFileUrl } from "../src/knowledge/source-urls.js";

const REV = "d2e4dbdd50def1eb3afd8a73e0900628fd95fa53";

describe("Excludes", () => {
  const ex = new Excludes();
  it.each([
    ".env",
    "services/api/.env",
    "services/api/.env.production",
    "deploy/tls.key",
    "certs/server.pem",
    "home/.ssh/id_rsa",
    "home/.ssh/id_ed25519.pub",
    "k8s/secrets/db.yaml",
    "k8s/app-secret.yml",
    "config/credentials.json",
    ".npmrc",
    "web/node_modules/react/index.js",
    "dist/app.js",
    "web/app.min.js",
    "package-lock.json",
    "logo.PNG",
    "data/app.sqlite",
  ])("excludes %s", (p) => expect(ex.match(p)).not.toBeNull());

  it.each([".env.example", "api/.env.sample", "src/environment.ts", "src/secretary.ts", "docs/build.md", "src/keys.ts"])(
    "allows %s",
    (p) => expect(ex.match(p)).toBeNull(),
  );

  it("adds a T0's globs, which work like .gitignore lines", () => {
    const more = new Excludes(["*.log", "fixtures/", "src/generated/**"]);
    expect(more.match("logs/app.log")).toBe("*.log");
    expect(more.match("test/fixtures/big.json")).toBe("fixtures/");
    expect(more.match("src/generated/api.ts")).toBe("src/generated/**");
    expect(more.match("src/api.ts")).toBeNull();
  });

  it("turns globs into anchored expressions", () => {
    expect(globToRegExp("**/*.{png,jpg}").test("a/b/c.jpg")).toBe(true);
    expect(globToRegExp("src/*.ts").test("src/a/b.ts")).toBe(false);
    expect(globToRegExp("a?c").test("abc")).toBe(true);
  });
});

describe("sourceFileUrl", () => {
  const path = "src/paymentservice/charge.js";
  it("links to the file at the pinned revision and lines on each host", () => {
    expect(sourceFileUrl("https://github.com/GoogleCloudPlatform/microservices-demo.git", REV, path, { start: 61, end: 85 })).toBe(
      `https://github.com/GoogleCloudPlatform/microservices-demo/blob/${REV}/${path}#L61-L85`,
    );
    expect(sourceFileUrl("git@github.com:org/repo.git", REV, "a.js", { start: 7, end: 7 })).toBe(`https://github.com/org/repo/blob/${REV}/a.js#L7`);
    expect(sourceFileUrl("https://gitlab.com/g/sub/repo.git", REV, "a b.js", { start: 1, end: 3 })).toBe(
      `https://gitlab.com/g/sub/repo/-/blob/${REV}/a%20b.js#L1-3`,
    );
    expect(sourceFileUrl("https://bitbucket.org/team/repo.git", REV, "a.js", { start: 2, end: 9 })).toBe(
      `https://bitbucket.org/team/repo/src/${REV}/a.js#lines-2:9`,
    );
    expect(sourceFileUrl("https://dev.azure.com/org/proj/_git/repo", REV, "src/a.cs", { start: 4, end: 8 })).toBe(
      `https://dev.azure.com/org/proj/_git/repo?path=%2Fsrc%2Fa.cs&version=GC${REV}&line=4&lineEnd=8&lineStartColumn=1&lineEndColumn=1`,
    );
    expect(sourceFileUrl("https://github.com/org/repo", REV, "a.js")).toBe(`https://github.com/org/repo/blob/${REV}/a.js`);
  });

  it("gives no link for unknown hosts, missing revisions or local sources", () => {
    expect(sourceFileUrl("https://git.example.com/shop/api.git", REV, "a.js")).toBeNull();
    expect(sourceFileUrl("https://github.com/org/repo", null, "a.js")).toBeNull();
    expect(sourceFileUrl("https://github.com/org/repo", "sha256:abc", "a.js")).toBeNull();
    expect(sourceFileUrl("C:/repos/shop", REV, "a.js")).toBeNull();
    expect(sourceFileUrl(null, REV, "a.js")).toBeNull();
  });

  it("drops credentials from repo addresses", () => {
    expect(repoWebUrl("https://user:token@github.com/org/repo.git")?.toString()).toBe("https://github.com/org/repo");
  });
});

describe("checkCitations", () => {
  it("links a source citation to its lines", () => {
    const evidence = new EvidenceRecord([{ kind: "src", sourceId: "demo", path: "a.js", revision: REV, lineStart: 1, lineEnd: 50 }]);
    const facts = { pages: new Set<string>(), sources: new Map([["demo", REV]]) };
    const [c] = checkCitations("It does X [src:demo:a.js#L10-L12].", evidence, facts, (id, p, lines) => `${id}/${p}#${lines.start}-${lines.end}`);
    expect(c).toMatchObject({ verified: true, source: { id: "demo", path: "a.js", lineStart: 10, lineEnd: 12, url: "demo/a.js#10-12" } });
  });
});
