// Knowledge Registry and Agent Manager together: what happens to a project's
// knowledge and agent as bigbang publishes, updates and withdraws it.
import { afterEach, describe, expect, it } from "vitest";
import { AgentManager, agentDefaults } from "../src/agents/manager.js";
import { createUniverse, type Universe } from "../src/universe.js";
import { HubMismatchError } from "../src/knowledge/registry.js";
import { samplePublication, sampleWithdrawal, testConfig, testUniverse, variant, withPageChange } from "./helpers.js";

let universe: Universe;
afterEach(() => universe?.close());

describe("publishing a project", () => {
  it("stores its knowledge and creates its agent, version 1", () => {
    universe = testUniverse();
    const result = universe.registry.publish(samplePublication(), "local");
    expect(result.status).toBe("created");

    const agents = universe.agents.list();
    expect(agents).toHaveLength(1);
    expect(agents[0]).toMatchObject({ id: "ag_sample", projectSlug: "sample", name: "Sample", status: "active" });
    expect(agents[0]!.current).toMatchObject({ version: 1, model: "anthropic:claude-sonnet-5-5", effort: "medium" });
    expect(agents[0]!.current.permissions).toEqual({ readSources: true });
  });

  it("takes the agent's persona hint from T0", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    expect(universe.agents.forProject("sample")!.current.personaHint).toMatch(/^The bookshop expert/);
  });

  it("creates one agent per project", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    universe.registry.publish(variant("second"), "local");
    // Listed by name: "Project second", "Sample".
    expect(universe.agents.list().map((a) => a.projectSlug)).toEqual(["second", "sample"]);
  });

  it("does nothing for the same knowledge published again", () => {
    universe = testUniverse();
    const first = universe.registry.publish(samplePublication(), "local");
    const again = universe.registry.publish(samplePublication(), "local");
    expect(again).toEqual({ ...first, status: "unchanged" });
    expect(universe.agents.forProject("sample")!.current.version).toBe(1);
  });
});

describe("publishing updated knowledge", () => {
  it("switches the project to the new snapshot, while open readers keep the old one", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    const before = universe.knowledge.open("sample")!;

    const updated = samplePublication();
    withPageChange(updated, "glossary.md", "---\ntitle: \"Glossary\"\n---\n# Glossary\n\n## Terms\n\nZebra: a new term.\n", "2099-01-01T00:00:00Z");
    expect(universe.registry.publish(updated, "token").status).toBe("updated");

    const after = universe.knowledge.open("sample")!;
    expect(after.snapshotId).not.toBe(before.snapshotId);
    expect(after.readPage("glossary.md")!.text).toContain("Zebra");
    expect(before.readPage("glossary.md")!.text).not.toContain("Zebra");
    expect(after.search("zebra", 5).map((p) => p.path)).toEqual(["glossary.md"]);
    expect(before.search("zebra", 5)).toEqual([]);
  });

  it("keeps the agent and its version: knowledge isn't agent configuration", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    const updated = samplePublication();
    withPageChange(updated, "glossary.md", "# Glossary\n\nchanged", "2099-01-01T00:00:00Z");
    universe.registry.publish(updated, "local");
    expect(universe.agents.forProject("sample")!.current.version).toBe(1);
  });

  it("ignores knowledge older than what it has", () => {
    universe = testUniverse();
    const newer = samplePublication();
    withPageChange(newer, "glossary.md", "# Glossary\n\nnew", "2099-01-01T00:00:00Z");
    universe.registry.publish(newer, "local");

    const older = samplePublication();
    withPageChange(older, "glossary.md", "# Glossary\n\nold", "2000-01-01T00:00:00Z");
    expect(universe.registry.publish(older, "local").status).toBe("ignored_older");
    expect(universe.knowledge.open("sample")!.readPage("glossary.md")!.text).toContain("new");
  });

  it("gives the agent a new version when the team changes its persona hint", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    const updated = samplePublication();
    updated.t0_yaml = updated.t0_yaml.replace("The bookshop expert", "The friendly bookshop expert");
    updated.manifest.generated = "2099-01-01T00:00:00Z";
    universe.registry.publish(updated, "local");

    const agent = universe.agents.forProject("sample")!;
    expect(agent.current.version).toBe(2);
    expect(agent.current.personaHint).toMatch(/^The friendly bookshop expert/);
  });
});

describe("withdrawing a project", () => {
  it("archives its agent and keeps its knowledge", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    universe.registry.withdraw(sampleWithdrawal());

    expect(universe.agents.list()).toEqual([]);
    expect(universe.agents.list({ includeArchived: true })[0]!.status).toBe("archived");
    expect(universe.knowledge.listProjects()[0]!.status).toBe("withdrawn");
    expect(universe.knowledge.open("sample")).not.toBeNull();
  });

  it("restores the same agent when the project is published again", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    universe.registry.withdraw(sampleWithdrawal());
    expect(universe.registry.publish(samplePublication(), "local").status).toBe("restored");

    const agent = universe.agents.forProject("sample")!;
    expect(agent).toMatchObject({ id: "ag_sample", status: "active" });
    expect(agent.current.version).toBe(1);
  });
});

describe("one universe, one hub", () => {
  it("refuses a publication from another hub", () => {
    universe = testUniverse();
    universe.registry.publish(samplePublication(), "local");
    const other = variant("other", (p) => (p.hub = { ...p.hub, id: "github.com/someone/else" }));
    expect(() => universe.registry.publish(other, "local")).toThrow(HubMismatchError);
  });

  it("accepts any hub when the operator allows it", () => {
    universe = testUniverse({ UNIVERSE_ALLOW_ANY_HUB: "true" });
    universe.registry.publish(samplePublication(), "local");
    const other = variant("other", (p) => (p.hub = { ...p.hub, id: "github.com/someone/else" }));
    expect(universe.registry.publish(other, "local").status).toBe("created");
  });
});

describe("universe's own settings", () => {
  it("give every agent a new version when the operator changes the model", () => {
    const config = testConfig();
    universe = createUniverse(config, { version: "test", databaseFile: ":memory:" });
    universe.registry.publish(samplePublication(), "local");

    // As at a restart on the same database with another model.
    const manager = new AgentManager(universe.db, universe.knowledge, agentDefaults({ ...config, model: "openai:gpt-test" }));
    manager.syncAll();
    expect(manager.forProject("sample")!.current).toMatchObject({ version: 2, model: "openai:gpt-test" });

    manager.syncAll();
    expect(manager.forProject("sample")!.current.version).toBe(2);
  });
});
