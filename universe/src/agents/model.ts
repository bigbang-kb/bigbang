// The only file that knows about model providers. UNIVERSE_MODEL is
// "provider:model", e.g. anthropic:claude-sonnet-5-5 or openai:<model>.
//
// Tested: anthropic, openai, openai-compatible (Ollama, vLLM, ...).
// Configurable but not tested yet: bedrock, google, azure. Their packages
// aren't installed by default; install the one you need.
//
// API keys come from each provider's usual environment variable
// (ANTHROPIC_API_KEY, OPENAI_API_KEY, ...), read by the provider package.
import type { JSONValue, LanguageModel } from "ai";

/** Provider-specific call options, as the AI SDK's providerOptions. */
export type ProviderOptions = Record<string, Record<string, JSONValue>>;

export interface ResolvedModel {
  provider: string;
  modelId: string;
  model: LanguageModel;
  providerOptions: ProviderOptions;
}

export interface ModelRequest {
  /** "provider:model". */
  spec: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
}

/** Turns an agent's model setting into a model; tests pass their own. */
export type ModelResolver = (request: ModelRequest) => Promise<ResolvedModel>;

export class ModelConfigError extends Error {}

export function parseModelSpec(spec: string): { provider: string; modelId: string } {
  const i = spec.indexOf(":");
  if (i <= 0 || i === spec.length - 1) throw new ModelConfigError(`"${spec}" isn't provider:model`);
  return { provider: spec.slice(0, i), modelId: spec.slice(i + 1) };
}

export function createModelResolver(env: NodeJS.ProcessEnv = process.env): ModelResolver {
  const cache = new Map<string, LanguageModel>();

  return async ({ spec, effort }) => {
    const { provider, modelId } = parseModelSpec(spec);
    let model = cache.get(spec);
    if (!model) {
      model = await loadModel(provider, modelId, env);
      cache.set(spec, model);
    }
    return { provider, modelId, model, providerOptions: providerOptionsFor(provider, effort) };
  };
}

async function loadModel(provider: string, modelId: string, env: NodeJS.ProcessEnv): Promise<LanguageModel> {
  switch (provider) {
    case "anthropic": {
      notBlank(env, "ANTHROPIC_API_KEY");
      const { createAnthropic } = await import("@ai-sdk/anthropic");
      return createAnthropic()(modelId);
    }
    case "openai": {
      notBlank(env, "OPENAI_API_KEY");
      const { createOpenAI } = await import("@ai-sdk/openai");
      return createOpenAI()(modelId);
    }
    case "openai-compatible": {
      const baseURL = env.UNIVERSE_OPENAI_COMPATIBLE_URL;
      if (!baseURL) {
        throw new ModelConfigError(
          "openai-compatible models need UNIVERSE_OPENAI_COMPATIBLE_URL, e.g. http://127.0.0.1:11434/v1 for Ollama",
        );
      }
      const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");
      const apiKey = env.UNIVERSE_OPENAI_COMPATIBLE_API_KEY;
      return createOpenAICompatible({ name: "openai-compatible", baseURL, ...(apiKey ? { apiKey } : {}) })(modelId);
    }
    case "bedrock":
      return optionalProvider("@ai-sdk/amazon-bedrock", "createAmazonBedrock", modelId);
    case "google":
      return optionalProvider("@ai-sdk/google", "createGoogleGenerativeAI", modelId);
    case "azure":
      return optionalProvider("@ai-sdk/azure", "createAzure", modelId);
    default:
      throw new ModelConfigError(
        `unknown model provider "${provider}". Use anthropic, openai, openai-compatible, bedrock, google or azure.`,
      );
  }
}

/**
 * A key set but left empty (as in a fresh copy of .env.example) counts as
 * missing. The provider packages would send it, and the provider's "invalid
 * key" reply wouldn't say what to fix.
 */
function notBlank(env: NodeJS.ProcessEnv, name: string): void {
  if (env[name] !== undefined && env[name]!.trim() === "") {
    throw new ModelConfigError(`${name} is empty: set it in universe/.env (or the environment) and restart universe`);
  }
}

/** Loads a provider whose package isn't a dependency, with a clear error when it's missing. */
async function optionalProvider(pkg: string, factory: string, modelId: string): Promise<LanguageModel> {
  let mod: Record<string, unknown>;
  try {
    mod = (await import(/* @vite-ignore */ pkg)) as Record<string, unknown>;
  } catch {
    throw new ModelConfigError(`this provider needs the ${pkg} package: run "npm install ${pkg}" in universe/`);
  }
  const create = mod[factory] as (() => (id: string) => LanguageModel) | undefined;
  if (typeof create !== "function") throw new ModelConfigError(`${pkg} has no ${factory}; check its version`);
  return create()(modelId);
}

function providerOptionsFor(provider: string, effort: ModelRequest["effort"]): ProviderOptions {
  switch (provider) {
    case "anthropic":
      return {
        anthropic: {
          effort,
          // Progress notes between tool calls, not the raw reasoning.
          thinking: { type: "adaptive", display: "updates" },
          // The system prompt and tools are stable per agent version and snapshot.
          cacheControl: { type: "ephemeral" },
        },
      };
    case "openai":
      // The provider drops it, with a warning, for models that don't reason.
      return { openai: { reasoningEffort: effort } };
    default:
      return {};
  }
}
