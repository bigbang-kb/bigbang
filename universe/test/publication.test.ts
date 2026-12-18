import { describe, expect, it } from "vitest";
import { LIMITS, contentHash, pagePathProblem, validatePublication } from "../src/knowledge/publication.js";
import { samplePublication, sampleWithdrawal } from "./helpers.js";

describe("validatePublication", () => {
  it("accepts what bigbang-kb announce builds from the sample project", () => {
    const result = validatePublication(samplePublication());
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("accepts a withdrawal", () => {
    expect(validatePublication(sampleWithdrawal()).ok).toBe(true);
  });

  it("requires the knowledge base when publishing", () => {
    const { pages: _pages, ...rest } = samplePublication();
    const result = validatePublication(rest);
    expect(result.ok).toBe(false);
  });

  it("rejects another format", () => {
    const result = validatePublication({ ...samplePublication(), format: "bigbang.publication/v2" });
    expect(result.ok).toBe(false);
  });

  it("rejects a knowledge base whose last bang didn't finish", () => {
    const p = samplePublication();
    (p.state as { status: string }).status = "running";
    expect(validatePublication(p).ok).toBe(false);
  });

  it("rejects an unsafe slug", () => {
    const p = samplePublication();
    p.project.slug = "../etc";
    expect(validatePublication(p).ok).toBe(false);
  });

  it.each([
    ["../secrets.md", "segment"],
    ["components/../../x.md", "segment"],
    ["/abs.md", "relative"],
    ["C:/x.md", "relative"],
    ["a\\b.md", "forward slashes"],
    ["html/index.md", "HTML site"],
    ["notes.txt", ".md"],
    ["a//b.md", "segment"],
  ])("rejects the page path %s", (bad, why) => {
    const p = samplePublication();
    p.pages[0]!.path = bad;
    const result = validatePublication(p);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join("\n")).toContain(why);
  });

  it("rejects a page listed twice", () => {
    const p = samplePublication();
    p.pages.push({ ...p.pages[0]! });
    const result = validatePublication(p);
    expect(result.ok ? "" : result.errors.join("\n")).toContain("listed twice");
  });

  it("rejects a page over the size limit", () => {
    const p = samplePublication();
    p.pages[0]!.content = "x".repeat(LIMITS.pageBytes + 1);
    const result = validatePublication(p);
    expect(result.ok ? "" : result.errors.join("\n")).toContain("larger than");
  });

  it("rejects a manifest date that isn't one", () => {
    const p = samplePublication();
    p.manifest.generated = "yesterday";
    expect(validatePublication(p).ok).toBe(false);
  });
});

describe("pagePathProblem", () => {
  it("accepts ordinary pages", () => {
    expect(pagePathProblem("overview.md")).toBeNull();
    expect(pagePathProblem("components/orders-service.md")).toBeNull();
  });
});

describe("contentHash", () => {
  it("ignores the order pages arrive in", () => {
    const a = samplePublication();
    const b = samplePublication();
    b.pages.reverse();
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it("changes when a page changes", () => {
    const a = samplePublication();
    const b = samplePublication();
    b.pages[0]!.content += "\nmore";
    expect(contentHash(a)).not.toBe(contentHash(b));
  });

  it("ignores manifest key order", () => {
    const a = samplePublication();
    const b = samplePublication();
    b.manifest = Object.fromEntries(Object.entries(b.manifest).reverse()) as typeof b.manifest;
    expect(contentHash(a)).toBe(contentHash(b));
  });
});
