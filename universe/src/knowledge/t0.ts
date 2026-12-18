// The few T0 settings universe uses. bigbang has already validated the T0; a
// publication is still untrusted, so every field is read defensively and
// anything unexpected is ignored.
import { parse as parseYaml } from "yaml";

export interface T0Hints {
  /** assistant.persona: how the team wants its project's assistant to sound. */
  persona: string | null;
  /** safety.exclude: globs never to read from any source (added to the built-in ones). */
  excludes: string[];
  /** Per source id: its `from` when it's a plain string, and its own `exclude` globs. */
  sources: Record<string, { from: string | null; excludes: string[] }>;
}

const MAX_PERSONA = 2000;

export function readT0Hints(t0Yaml: string): T0Hints {
  let doc: unknown;
  try {
    // The yaml package's default schema has no custom tags that run code.
    doc = parseYaml(t0Yaml, { maxAliasCount: 100 });
  } catch {
    return { persona: null, excludes: [], sources: {} };
  }
  const assistant = field(doc, "assistant");
  const persona = field(assistant, "persona");
  const exclude = field(field(doc, "safety"), "exclude");
  return {
    persona: typeof persona === "string" && persona.trim() ? persona.trim().slice(0, MAX_PERSONA) : null,
    excludes: strings(exclude),
    sources: readSources(field(doc, "sources")),
  };
}

/** T0 `sources:` holds sections (project, shared, docs, ...), each a list of sources with an id. */
function readSources(sections: unknown): T0Hints["sources"] {
  const out: T0Hints["sources"] = {};
  if (!sections || typeof sections !== "object" || Array.isArray(sections)) return out;
  for (const list of Object.values(sections as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = field(item, "id");
      if (typeof id !== "string" || id in out) continue;
      const from = field(item, "from");
      out[id] = { from: typeof from === "string" ? from : null, excludes: strings(field(item, "exclude")) };
    }
  }
  return out;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((g): g is string => typeof g === "string") : [];
}

function field(obj: unknown, key: string): unknown {
  return obj && typeof obj === "object" && !Array.isArray(obj) ? (obj as Record<string, unknown>)[key] : undefined;
}
