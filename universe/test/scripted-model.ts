// A stand-in model for tests: it plays back a script of steps instead of
// calling a provider. Each step is either tool calls or an answer.
import type { LanguageModelV4StreamPart, LanguageModelV4StreamResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { ModelResolver } from "../src/agents/model.js";

export type ScriptStep =
  | { tools: { name: string; input: Record<string, unknown> }[] }
  | { text: string }
  | { error: Error }
  /** Streams this text, then waits until the run is aborted. */
  | { hang: string };

const USAGE = {
  inputTokens: { total: 100, noCache: 60, cacheRead: 40, cacheWrite: 0 },
  outputTokens: { total: 20, text: 20, reasoning: 0 },
};

export function scriptedModel(script: ScriptStep[], options: { repeatLast?: boolean } = {}): MockLanguageModelV4 {
  let call = 0;
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "scripted",
    doStream: async ({ abortSignal }) => {
      const step = script[Math.min(call, script.length - 1)];
      if (!step || (call >= script.length && !options.repeatLast)) throw new Error(`the script has no step ${call + 1}`);
      call++;
      return streamFor(step, call, abortSignal);
    },
  });
}

function streamFor(step: ScriptStep, n: number, abortSignal: AbortSignal | undefined): LanguageModelV4StreamResult {
  if ("error" in step) throw step.error;
  const parts: LanguageModelV4StreamPart[] = [{ type: "stream-start", warnings: [] }];

  if ("tools" in step) {
    step.tools.forEach((t, i) =>
      parts.push({ type: "tool-call", toolCallId: `call-${n}-${i}`, toolName: t.name, input: JSON.stringify(t.input) }),
    );
    parts.push({ type: "finish", usage: USAGE, finishReason: { unified: "tool-calls", raw: "tool_use" } });
    return { stream: fromParts(parts) };
  }

  const text = "text" in step ? step.text : step.hang;
  const id = `text-${n}`;
  parts.push({ type: "text-start", id });
  // Several deltas, as a real model streams.
  for (const piece of text.match(/[\s\S]{1,40}/g) ?? []) parts.push({ type: "text-delta", id, delta: piece });

  if ("hang" in step) {
    return {
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          for (const p of parts) controller.enqueue(p);
          abortSignal?.addEventListener("abort", () => controller.error(abortSignal.reason));
        },
      }),
    };
  }
  parts.push({ type: "text-end", id });
  parts.push({ type: "finish", usage: USAGE, finishReason: { unified: "stop", raw: "end_turn" } });
  return { stream: fromParts(parts) };
}

function fromParts(parts: LanguageModelV4StreamPart[]): ReadableStream<LanguageModelV4StreamPart> {
  return new ReadableStream({
    start(controller) {
      for (const p of parts) controller.enqueue(p);
      controller.close();
    },
  });
}

/** A resolver that always returns `model`, and records which settings were asked for. */
export function resolverFor(model: MockLanguageModelV4): ModelResolver & { requests: { spec: string; effort: string }[] } {
  const requests: { spec: string; effort: string }[] = [];
  const resolve = async (req: { spec: string; effort: string }) => {
    requests.push(req);
    return { provider: "mock", modelId: "scripted", model, providerOptions: {} };
  };
  return Object.assign(resolve, { requests });
}

/** Reads a UI message stream response into its chunks. */
export async function readChunks(res: Response): Promise<Record<string, unknown>[]> {
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);
}

export function answerText(chunks: Record<string, unknown>[]): string {
  return chunks
    .filter((c) => c.type === "text-delta")
    .map((c) => c.delta as string)
    .join("");
}
