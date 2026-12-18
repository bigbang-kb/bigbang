// The tools an agent uses to read its project's knowledge. All are read-only,
// bound to one project at one snapshot, and cap what they return. Everything
// they return is added to the conversation's evidence record.
import { tool } from "ai";
import { z } from "zod";
import { MAX_LINES, type SourceReadResult } from "../knowledge/sources.js";
import type { ProjectKnowledge } from "../knowledge/store.js";
import { sourceCitationsInPage, type Evidence } from "./evidence.js";

export const MAX_PAGE_CHARS = 20_000;
const MAX_LISTED_PAGES = 300;

/** Receives what each tool call did, for the evidence record and the run log. */
export interface ToolRecorder {
  evidence(items: Evidence[]): void;
  call(entry: { tool: string; input: unknown; refs: string[]; durationMs: number; ok: boolean }): void;
}

export interface ToolContext {
  kb: ProjectKnowledge;
  /** Source id → revision of the snapshot, for citations inside pages. */
  sourceRevisions: ReadonlyMap<string, string | null>;
  recorder: ToolRecorder;
  /**
   * Reads a source file at the snapshot's revision. Absent when the agent may
   * not read source code: read_source is then not offered at all.
   */
  readSource?: (sourceId: string, request: { path: string; startLine?: number; endLine?: number }) => Promise<SourceReadResult>;
}

export function createTools({ kb, sourceRevisions, recorder, readSource }: ToolContext) {
  /** Runs a tool body, logs the call, and turns an exception into a result the model can read. */
  function run<I, O>(name: string, input: I, body: () => { output: O; refs: string[] }): O | { error: string } {
    const started = performance.now();
    try {
      const { output, refs } = body();
      recorder.call({ tool: name, input, refs, durationMs: Math.round(performance.now() - started), ok: true });
      return output;
    } catch {
      recorder.call({ tool: name, input, refs: [], durationMs: Math.round(performance.now() - started), ok: false });
      return { error: `${name} failed. Try again differently, or answer from what you have.` };
    }
  }

  /** The async counterpart of run(), for tools that wait on I/O. */
  async function runAsync<I, O>(name: string, input: I, body: () => Promise<{ output: O; refs: string[] }>): Promise<O | { error: string }> {
    const started = performance.now();
    try {
      const { output, refs } = await body();
      recorder.call({ tool: name, input, refs, durationMs: Math.round(performance.now() - started), ok: true });
      return output;
    } catch {
      recorder.call({ tool: name, input, refs: [], durationMs: Math.round(performance.now() - started), ok: false });
      return { error: `${name} failed. Try again differently, or answer from what you have.` };
    }
  }

  const knowledgeTools = {
    list_pages: tool({
      description:
        "List the knowledge base's pages: path, title, one-line summary and kind. " +
        "Filter by kind (for example component, api, data) to see one group.",
      inputSchema: z.object({
        kind: z.string().max(40).optional().describe("Only pages of this kind, e.g. component, api, data."),
      }),
      execute: async (input) =>
        run("list_pages", input, () => {
          const pages = kb.listPages(input.kind ? { kind: input.kind } : {});
          return {
            output: { pages: pages.slice(0, MAX_LISTED_PAGES), total: pages.length },
            refs: [],
          };
        }),
    }),

    search_kb: tool({
      description:
        "Search the knowledge base's page sections by words. Returns the best matching sections with a snippet. " +
        "Read the page (or section) before relying on it.",
      inputSchema: z.object({
        query: z.string().min(1).max(200).describe("Words to look for, e.g. 'payment card types'."),
        limit: z.number().int().min(1).max(10).optional().describe("How many sections to return, 1-10 (default 6)."),
      }),
      execute: async (input) =>
        run("search_kb", input, () => {
          const results = kb.search(input.query, input.limit ?? 6);
          recorder.evidence(results.map((r) => ({ kind: "kb", path: r.path, section: r.section })));
          return {
            output: { results },
            refs: results.map((r) => `kb:${r.path}#${r.section}`),
          };
        }),
    }),

    read_page: tool({
      description:
        "Read a knowledge base page, or one section of it (by section slug or heading). " +
        "Returns the text and the page's outline of sections.",
      inputSchema: z.object({
        path: z.string().min(1).max(512).describe("Page path as listed, e.g. components/checkout.md."),
        section: z.string().max(200).optional().describe("A section slug or heading, to read only that part."),
      }),
      execute: async (input) =>
        run<typeof input, Record<string, unknown>>("read_page", input, () => {
          const page = kb.readPage(input.path, input.section);
          if (!page) {
            const exists = input.section ? kb.readPage(input.path) : null;
            return {
              output: {
                error: exists
                  ? `No section "${input.section}" in ${input.path}. Its sections: ${exists.sections.map((s) => s.slug).join(", ")}.`
                  : `No page "${input.path}". Use list_pages or search_kb to find the right path.`,
              },
              refs: [],
            };
          }
          const truncated = page.text.length > MAX_PAGE_CHARS;
          const text = truncated ? page.text.slice(0, MAX_PAGE_CHARS) : page.text;
          recorder.evidence([
            { kind: "kb", path: page.path, section: page.section },
            ...sourceCitationsInPage(text, sourceRevisions),
          ]);
          return {
            output: {
              path: page.path,
              title: page.title,
              section: page.section,
              text,
              truncated,
              ...(truncated ? { note: "The page is long; read one section at a time for the rest." } : {}),
              sections: page.sections.filter((s) => s.heading).map((s) => s.slug),
            },
            refs: [`kb:${page.path}${page.section ? `#${page.section}` : ""}`],
          };
        }),
    }),
  };
  if (!readSource) return knowledgeTools;

  const sourceIds = [...sourceRevisions.keys()];
  return {
    ...knowledgeTools,
    read_source: tool({
      description:
        "Read lines of a source file at the exact revision the knowledge base was built from, to confirm a detail " +
        `or see code a page cites. Returns up to ${MAX_LINES} numbered lines. Sources: ${sourceIds.join(", ") || "none"}. ` +
        "Some sources can't be read (for example local folders); then answer from the knowledge base.",
      inputSchema: z.object({
        source: z.string().min(1).max(200).describe("The source id, as in the knowledge base's citations."),
        path: z.string().min(1).max(1024).describe("The file's path inside the source, e.g. src/paymentservice/charge.js."),
        startLine: z.number().int().min(1).optional().describe("First line to read (default 1)."),
        endLine: z.number().int().min(1).optional().describe(`Last line to read (at most ${MAX_LINES} lines from startLine).`),
      }),
      execute: async (input) =>
        runAsync<typeof input, Record<string, unknown>>("read_source", input, async () => {
          if (!sourceRevisions.has(input.source)) {
            return { output: { unavailable: `There's no source "${input.source}". The sources are: ${sourceIds.join(", ")}.` }, refs: [] };
          }
          const result = await readSource(input.source, {
            path: input.path,
            ...(input.startLine ? { startLine: input.startLine } : {}),
            ...(input.endLine ? { endLine: input.endLine } : {}),
          });
          if (!result.ok) return { output: { unavailable: result.reason }, refs: [] };
          const f = result.file;
          recorder.evidence([
            { kind: "src", sourceId: f.sourceId, path: f.path, revision: f.revision, lineStart: f.startLine, lineEnd: f.endLine },
          ]);
          return {
            output: {
              source: f.sourceId,
              path: f.path,
              revision: f.revision,
              startLine: f.startLine,
              endLine: f.endLine,
              totalLines: f.totalLines,
              text: f.text,
              ...(f.endLine < f.totalLines ? { note: `The file has ${f.totalLines} lines; ask for another range for more.` } : {}),
              cite: `[src:${f.sourceId}:${f.path}#L${f.startLine}-L${f.endLine}]`,
            },
            refs: [`src:${f.sourceId}:${f.path}#L${f.startLine}-L${f.endLine}`],
          };
        }),
    }),
  };
}

export type KnowledgeTools = ReturnType<typeof createTools>;
