// UNIVERSE_MODEL and the providers' settings.
import { describe, expect, it } from "vitest";
import { createModelResolver, parseModelSpec } from "../src/agents/model.js";

describe("model settings", () => {
  it("parses provider:model", () => {
    expect(parseModelSpec("anthropic:claude-sonnet-5-5")).toEqual({ provider: "anthropic", modelId: "claude-sonnet-5-5" });
    expect(parseModelSpec("openai-compatible:llama3.3:70b")).toEqual({ provider: "openai-compatible", modelId: "llama3.3:70b" });
    expect(() => parseModelSpec("claude")).toThrow(/isn't provider:model/);
  });

  it("says a key left empty is missing, instead of sending it", async () => {
    const resolve = createModelResolver({ ANTHROPIC_API_KEY: " ", OPENAI_API_KEY: "" });
    await expect(resolve({ spec: "anthropic:claude-sonnet-5-5", effort: "medium" })).rejects.toThrow(
      /ANTHROPIC_API_KEY is empty: set it in universe\/\.env/,
    );
    await expect(resolve({ spec: "openai:some-model", effort: "medium" })).rejects.toThrow(/OPENAI_API_KEY is empty/);
  });

  it("explains settings a provider needs", async () => {
    const resolve = createModelResolver({});
    await expect(resolve({ spec: "openai-compatible:llama", effort: "low" })).rejects.toThrow(/UNIVERSE_OPENAI_COMPATIBLE_URL/);
    await expect(resolve({ spec: "mystery:model", effort: "low" })).rejects.toThrow(/unknown model provider "mystery"/);
  });

  it("uses a key that is set", async () => {
    const resolve = createModelResolver({ ANTHROPIC_API_KEY: "test-placeholder" });
    const resolved = await resolve({ spec: "anthropic:claude-sonnet-5-5", effort: "high" });
    expect(resolved).toMatchObject({ provider: "anthropic", modelId: "claude-sonnet-5-5", providerOptions: { anthropic: { effort: "high" } } });
  });
});
