import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toMatchExpression } from "../src/knowledge/store.js";
import type { Universe } from "../src/universe.js";
import { samplePublication, testUniverse } from "./helpers.js";

let universe: Universe;
beforeAll(() => {
  universe = testUniverse();
  universe.registry.publish(samplePublication(), "local");
});
afterAll(() => universe.close());

describe("KnowledgeStore", () => {
  it("lists published projects", () => {
    expect(universe.knowledge.listProjects()).toEqual([
      { slug: "sample", name: "Sample", description: expect.any(String), status: "active" },
    ]);
  });

  it("returns nothing for an unknown project or a snapshot of another project", () => {
    expect(universe.knowledge.open("nope")).toBeNull();
    const id = universe.knowledge.open("sample")!.snapshotId;
    expect(universe.knowledge.open("other", id)).toBeNull();
  });

  it("gives the project context: about, starter questions, persona hint and freshness", () => {
    const ctx = universe.knowledge.open("sample")!.context();
    expect(ctx.name).toBe("Sample");
    expect(ctx.about).toBeTruthy();
    expect(ctx.starterQuestions.length).toBeGreaterThan(0);
    expect(ctx.hints.persona).toMatch(/bookshop expert/);
    expect(ctx.freshness.generated).toBe(samplePublication().manifest.generated);
    expect(ctx.freshness.sources.map((s) => s.id)).toContain("catalog-api");
  });

  it("lists every page, without the HTML site", () => {
    const pages = universe.knowledge.open("sample")!.listPages();
    expect(pages.length).toBe(samplePublication().pages.length);
    expect(pages.find((p) => p.path === "components/orders-service.md")).toMatchObject({ kind: "component" });
    expect(pages.some((p) => p.path.startsWith("html/"))).toBe(false);
  });

  it("filters pages by kind", () => {
    const apis = universe.knowledge.open("sample")!.listPages({ kind: "api" });
    expect(apis.length).toBeGreaterThan(0);
    expect(apis.every((p) => p.path.startsWith("apis/"))).toBe(true);
  });

  it("reads a whole page without its frontmatter, with its outline", () => {
    const page = universe.knowledge.open("sample")!.readPage("build-and-deploy.md")!;
    expect(page.text.startsWith("---")).toBe(false);
    expect(page.section).toBeNull();
    expect(page.sections.map((s) => s.slug)).toContain("pipelines");
  });

  it("reads one section, by slug or heading", () => {
    const kb = universe.knowledge.open("sample")!;
    const bySlug = kb.readPage("build-and-deploy.md", "pipelines")!;
    expect(bySlug.text.startsWith("## Pipelines")).toBe(true);
    expect(bySlug.text).not.toContain("## Artifacts");
    expect(kb.readPage("build-and-deploy.md", "Pipelines")!.section).toBe("pipelines");
    expect(kb.readPage("build-and-deploy.md", "no-such-section")).toBeNull();
    expect(kb.readPage("no-such-page.md")).toBeNull();
  });

  it("finds sections by their words, best match first", () => {
    const hits = universe.knowledge.open("sample")!.search("pipelines artifacts registries", 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.path).toBe("build-and-deploy.md");
    expect(hits[0]).toMatchObject({ section: expect.any(String), title: expect.any(String), snippet: expect.any(String) });
  });

  it("caps the number of results", () => {
    expect(universe.knowledge.open("sample")!.search("the", 100).length).toBeLessThanOrEqual(10);
  });

  it("treats search syntax in a question as plain words", () => {
    const kb = universe.knowledge.open("sample")!;
    expect(() => kb.search('pipelines" OR NEAR(x y) * ^title: -', 5)).not.toThrow();
    expect(kb.search("!!! ???", 5)).toEqual([]);
  });
});

describe("toMatchExpression", () => {
  it("quotes each word and drops everything else", () => {
    expect(toMatchExpression('How does "checkout" work? (title:x)')).toBe('"how" OR "does" OR "checkout" OR "work" OR "title" OR "x"');
    expect(toMatchExpression("   ")).toBeNull();
  });

  it("removes repeated words and caps their number", () => {
    expect(toMatchExpression("a A a")).toBe('"a"');
    expect(toMatchExpression(Array.from({ length: 40 }, (_, i) => `w${i}`).join(" "))!.split(" OR ")).toHaveLength(16);
  });
});
