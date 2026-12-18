import { describe, expect, it } from "vitest";
import { parseCitations, verifyCitation, type SnapshotFacts } from "../src/agents/citations.js";
import { EvidenceRecord, sourceCitationsInPage } from "../src/agents/evidence.js";

const SOURCES = new Set(["shop", "infra"]);
const facts: SnapshotFacts = {
  pages: new Set(["components/payment.md", "security.md"]),
  sources: new Map([
    ["shop", "abc123"],
    ["infra", null],
  ]),
};

function verify(answer: string, evidence: EvidenceRecord) {
  return parseCitations(answer, SOURCES).map((c) => ({ raw: c.raw, ...verifyCitation(c, evidence, facts) }));
}

describe("parseCitations", () => {
  it("reads every form", () => {
    const text =
      "Cards [kb:components/payment.md#how-it-works] and [kb:security.md]. " +
      "Code [src:shop:src/pay.js#L61-L85], [shop:src/pay.js#L70], [src:shop:README.md] and [shop:a.go#L3-9].";
    expect(parseCitations(text, SOURCES).map(({ start: _s, end: _e, ...c }) => c)).toEqual([
      { kind: "kb", raw: "[kb:components/payment.md#how-it-works]", path: "components/payment.md", section: "how-it-works" },
      { kind: "kb", raw: "[kb:security.md]", path: "security.md", section: null },
      { kind: "src", raw: "[src:shop:src/pay.js#L61-L85]", sourceId: "shop", path: "src/pay.js", lineStart: 61, lineEnd: 85 },
      { kind: "src", raw: "[shop:src/pay.js#L70]", sourceId: "shop", path: "src/pay.js", lineStart: 70, lineEnd: 70 },
      { kind: "src", raw: "[src:shop:README.md]", sourceId: "shop", path: "README.md", lineStart: null, lineEnd: null },
      { kind: "src", raw: "[shop:a.go#L3-9]", sourceId: "shop", path: "a.go", lineStart: 3, lineEnd: 9 },
    ]);
  });

  it("records where each citation is", () => {
    const text = "See [kb:security.md].";
    const [c] = parseCitations(text, SOURCES);
    expect(text.slice(c!.start, c!.end)).toBe("[kb:security.md]");
  });

  it("ignores bracketed text that isn't a citation", () => {
    expect(parseCitations("[see:overview] [T0:project.description] [x] [note: y]", SOURCES)).toEqual([]);
  });

  it("keeps an unknown prefixed source, to be reported as unknown", () => {
    expect(parseCitations("[src:nope:a.js#L1]", SOURCES)).toHaveLength(1);
  });

  it("ignores citations inside code", () => {
    const text = "Real [kb:security.md].\n\n```md\n[kb:components/payment.md]\n```\n\nAnd `[shop:x.js#L1]` inline.";
    expect(parseCitations(text, SOURCES).map((c) => c.raw)).toEqual(["[kb:security.md]"]);
  });

  it("ignores an unclosed fence to the end", () => {
    expect(parseCitations("```\n[kb:security.md]", SOURCES)).toEqual([]);
  });
});

describe("verifyCitation: KB pages", () => {
  it("verifies a page that was read whole, with or without a section", () => {
    const ev = new EvidenceRecord([{ kind: "kb", path: "components/payment.md", section: null }]);
    expect(verify("[kb:components/payment.md] [kb:components/payment.md#anything]", ev).map((v) => v.verified)).toEqual([true, true]);
  });

  it("verifies a section only if that section was returned", () => {
    const ev = new EvidenceRecord([{ kind: "kb", path: "components/payment.md", section: "how-it-works" }]);
    expect(verify("[kb:components/payment.md#how-it-works] [kb:components/payment.md#How it works]", ev).every((v) => v.verified)).toBe(true);
    expect(verify("[kb:components/payment.md#risks]", ev)[0]).toMatchObject({ verified: false, reason: "not_retrieved" });
  });

  it("doesn't verify a real page that was never read", () => {
    expect(verify("[kb:security.md]", new EvidenceRecord())[0]).toMatchObject({ verified: false, reason: "not_retrieved" });
  });

  it("reports a page that doesn't exist", () => {
    expect(verify("[kb:made-up.md]", new EvidenceRecord())[0]).toMatchObject({ verified: false, reason: "unknown_page" });
  });
});

describe("verifyCitation: sources", () => {
  const read = (lineStart: number | null, lineEnd: number | null, revision: string | null = "abc123") =>
    new EvidenceRecord([{ kind: "src", sourceId: "shop", path: "src/pay.js", revision, lineStart, lineEnd }]);

  it("verifies lines inside what was returned", () => {
    expect(verify("[src:shop:src/pay.js#L61-L85] [shop:src/pay.js#L70]", read(50, 100)).every((v) => v.verified)).toBe(true);
  });

  it("verifies any lines of a file read whole, and a citation without lines", () => {
    expect(verify("[shop:src/pay.js#L900]", read(null, null))[0]!.verified).toBe(true);
    expect(verify("[src:shop:src/pay.js]", read(10, 20))[0]!.verified).toBe(true);
  });

  it("joins neighbouring ranges", () => {
    const ev = new EvidenceRecord([
      { kind: "src", sourceId: "shop", path: "src/pay.js", revision: "abc123", lineStart: 1, lineEnd: 50 },
      { kind: "src", sourceId: "shop", path: "src/pay.js", revision: "abc123", lineStart: 51, lineEnd: 90 },
    ]);
    expect(verify("[shop:src/pay.js#L40-L60]", ev)[0]!.verified).toBe(true);
    expect(verify("[shop:src/pay.js#L80-L95]", ev)[0]).toMatchObject({ verified: false, reason: "lines_outside" });
  });

  it("doesn't verify lines beyond what was returned", () => {
    expect(verify("[shop:src/pay.js#L61-L85]", read(61, 70))[0]).toMatchObject({ verified: false, reason: "lines_outside" });
  });

  it("doesn't verify a file read at another revision", () => {
    expect(verify("[shop:src/pay.js#L61]", read(1, 100, "other"))[0]).toMatchObject({ verified: false, reason: "wrong_revision" });
  });

  it("doesn't verify a file never read, or an unknown source", () => {
    expect(verify("[shop:src/other.js#L1]", read(1, 100))[0]).toMatchObject({ verified: false, reason: "not_retrieved" });
    expect(verify("[src:nope:a.js]", read(1, 100))[0]).toMatchObject({ verified: false, reason: "unknown_source" });
  });
});

describe("sourceCitationsInPage", () => {
  it("turns a read page's source citations into evidence at the snapshot's revisions", () => {
    const page = "Charges cards [shop:src/pay.js#L61-L85] via [infra:main.tf#L3]. Not [T0:project.description] or [other:x#L1].";
    expect(sourceCitationsInPage(page, facts.sources)).toEqual([
      { kind: "src", sourceId: "shop", path: "src/pay.js", revision: "abc123", lineStart: 61, lineEnd: 85 },
      { kind: "src", sourceId: "infra", path: "main.tf", revision: null, lineStart: 3, lineEnd: 3 },
    ]);
  });

  it("makes a re-cited page citation verified", () => {
    const ev = new EvidenceRecord(sourceCitationsInPage("[shop:src/pay.js#L61-L85]", facts.sources));
    expect(verify("[shop:src/pay.js#L61-L85]", ev)[0]!.verified).toBe(true);
    expect(verify("[shop:src/pay.js#L60-L85]", ev)[0]!.verified).toBe(false);
  });
});
