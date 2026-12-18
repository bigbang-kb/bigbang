import { describe, expect, it } from "vitest";
import { slugify, splitFrontmatter, splitSections } from "../src/knowledge/markdown.js";

describe("splitFrontmatter", () => {
  it("reads quoted frontmatter and strips it from the body", () => {
    const { frontmatter, body } = splitFrontmatter('---\ntitle: "Orders: service"\nsummary: "x"\n---\n# Orders\n');
    expect(frontmatter.title).toBe("Orders: service");
    expect(body).toBe("# Orders\n");
  });

  it("treats a page without frontmatter as all body", () => {
    expect(splitFrontmatter("# Hi\n")).toEqual({ frontmatter: {}, body: "# Hi\n" });
  });

  it("survives broken frontmatter", () => {
    const { frontmatter, body } = splitFrontmatter("---\ntitle: [unclosed\n---\nbody");
    expect(frontmatter).toEqual({});
    expect(body).toBe("body");
  });

  it("handles CRLF line endings", () => {
    const { frontmatter, body } = splitFrontmatter("---\r\ntitle: A\r\n---\r\ntext");
    expect(frontmatter.title).toBe("A");
    expect(body).toBe("text");
  });
});

describe("splitSections", () => {
  it("splits at ## headings, with the title and lead in the intro", () => {
    const sections = splitSections("# Page\n\nLead.\n\n## First part\n\nOne.\n\n## Second\n\nTwo.\n");
    expect(sections.map((s) => [s.slug, s.heading, s.text])).toEqual([
      ["intro", "", "# Page\n\nLead."],
      ["first-part", "First part", "One."],
      ["second", "Second", "Two."],
    ]);
    expect(sections.map((s) => s.position)).toEqual([0, 1, 2]);
  });

  it("ignores headings inside code fences", () => {
    const sections = splitSections("## Real\n\n```md\n## Not a heading\n```\n\n~~~\n## Nor this\n~~~\n");
    expect(sections).toHaveLength(1);
    expect(sections[0]!.text).toContain("## Not a heading");
  });

  it("keeps ### headings inside their section", () => {
    expect(splitSections("## A\n\n### A.1\n\ntext")).toHaveLength(1);
  });

  it("makes repeated headings unique", () => {
    expect(splitSections("## Notes\n\na\n\n## Notes\n\nb").map((s) => s.slug)).toEqual(["notes", "notes-2"]);
  });
});

describe("slugify", () => {
  it("makes readable, stable slugs", () => {
    expect(slugify("Where it runs & how to observe it")).toBe("where-it-runs-how-to-observe-it");
    expect(slugify("Café prices (EUR)")).toBe("cafe-prices-eur");
    expect(slugify("  API: v2  ")).toBe("api-v2");
  });
});
