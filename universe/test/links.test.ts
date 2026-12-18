import { describe, expect, it } from "vitest";
import { resolvePageLink, resolveSkillLink } from "../web/src/links.js";

describe("resolvePageLink", () => {
  it("resolves links relative to the current page", () => {
    expect(resolvePageLink("index.md", "overview.md")).toEqual({ path: "overview.md" });
    expect(resolvePageLink("components/a.md", "b.md")).toEqual({ path: "components/b.md" });
    expect(resolvePageLink("components/a.md", "../apis/x.md#errors")).toEqual({ path: "apis/x.md", section: "errors" });
    expect(resolvePageLink("index.md", "./components/my%20page.md")).toEqual({ path: "components/my page.md" });
  });

  it("leaves other links alone", () => {
    expect(resolvePageLink("index.md", "https://example.com/x.md")).toBeNull();
    expect(resolvePageLink("index.md", "#section")).toBeNull();
    expect(resolvePageLink("index.md", "/abs.md")).toBeNull();
    expect(resolvePageLink("index.md", "diagram.png")).toBeNull();
    expect(resolvePageLink("index.md", "javascript:alert(1)//.md")).toBeNull();
  });

  it("refuses links that leave the knowledge base", () => {
    expect(resolvePageLink("index.md", "../outside.md")).toBeNull();
    expect(resolvePageLink("index.md", "%E0%A4%A.md")).toBeNull();
  });
});

describe("resolveSkillLink", () => {
  it("maps the project skill's links into the knowledge base", () => {
    expect(resolveSkillLink("shop", "../../knowledgebase/components/frontend.md")).toEqual({ path: "components/frontend.md" });
  });

  it("refuses links outside the knowledge base", () => {
    expect(resolveSkillLink("shop", "../../T0.yaml.md")).toBeNull();
    expect(resolveSkillLink("shop", "other.md")).toBeNull();
  });
});
