import { describe, expect, it } from "vitest";
import { chipLabel, linkCitations, toolActivity } from "../web/src/chat/answer.js";
import type { CitationDto } from "../src/shared/api.js";

const checked: CitationDto[] = [
  { raw: "[kb:components/pay.md#how-it-works]", kind: "kb", verified: true, page: { path: "components/pay.md", section: "how-it-works" } },
  { raw: "[shop:src/pay.js#L61-L85]", kind: "src", verified: false, reason: "not_retrieved", source: { id: "shop", path: "src/pay.js", lineStart: 61, lineEnd: 85 } },
];

describe("linkCitations", () => {
  it("turns checked citations into numbered chip links, once per citation", () => {
    const { text, chips } = linkCitations(
      "Cards [kb:components/pay.md#how-it-works]. Code [shop:src/pay.js#L61-L85]. Again [kb:components/pay.md#how-it-works].",
      checked,
    );
    expect(text).toBe("Cards [1](#cite-0). Code [2](#cite-1). Again [1](#cite-0).");
    expect(chips.map((c) => c.raw)).toEqual([checked[0]!.raw, checked[1]!.raw]);
  });

  it("shows prefixed citations as pending while the answer streams", () => {
    const { text, chips } = linkCitations("A [kb:x.md] and [src:shop:a.js#L1], not [shop:b.js#L2].", null);
    expect(text).toBe("A [1](#cite-0) and [2](#cite-1), not [shop:b.js#L2].");
    expect(chips).toEqual([
      { raw: "[kb:x.md]", kind: "kb", pending: true },
      { raw: "[src:shop:a.js#L1]", kind: "src", pending: true },
    ]);
  });

  it("leaves code blocks alone", () => {
    const answer = "See [kb:components/pay.md#how-it-works].\n\n```\n[kb:components/pay.md#how-it-works]\n```\n";
    expect(linkCitations(answer, checked).text).toBe("See [1](#cite-0).\n\n```\n[kb:components/pay.md#how-it-works]\n```\n");
  });
});

describe("chipLabel", () => {
  it("names the page and section, or the file and lines", () => {
    expect(chipLabel(checked[0]!)).toBe("pay › how-it-works");
    expect(chipLabel(checked[1]!)).toBe("pay.js:61-85");
    expect(chipLabel({ raw: "[kb:x.md]", kind: "kb", pending: true })).toBe("x.md");
  });
});

describe("toolActivity", () => {
  it("says what each tool did", () => {
    expect(toolActivity("search_kb", { query: "card" })).toBe("Searched the knowledge base for “card”");
    expect(toolActivity("read_page", { path: "a.md", section: "b" })).toBe("Read a.md › b");
    expect(toolActivity("read_source", { source: "shop", path: "src/pay.js", startLine: 61, endLine: 85 })).toBe(
      "Read the code in shop: src/pay.js, lines 61–85",
    );
    expect(toolActivity("read_source", { source: "shop", path: "src/pay.js" })).toBe("Read the code in shop: src/pay.js");
    expect(toolActivity("list_pages", {})).toBe("Listed the pages");
    expect(toolActivity("search_kb", undefined)).toBe("Searching the knowledge base");
  });
});
