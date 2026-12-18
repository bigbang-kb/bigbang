// The few T0 settings universe uses. bigbang has already validated the T0; a
// publication is still untrusted, so every field is read defensively and
// anything unexpected is ignored.
import { parse as parseYaml } from "yaml";

export interface T0Hints {
  /** assistant.persona: how the team wants its project's assistant to sound. */
  persona: string | null;
  /** safety.exclude: globs never to read from any source (added to the built-in ones). */
  excludes: string[];
}

const MAX_PERSONA = 2000;

export function readT0Hints(t0Yaml: string): T0Hints {
  let doc: unknown;
  try {
    // The yaml package's default schema has no custom tags that run code.
    doc = parseYaml(t0Yaml, { maxAliasCount: 100 });
  } catch {
    return { persona: null, excludes: [] };
  }
  const assistant = field(doc, "assistant");
  const persona = field(assistant, "persona");
  const exclude = field(field(doc, "safety"), "exclude");
  return {
    persona: typeof persona === "string" && persona.trim() ? persona.trim().slice(0, MAX_PERSONA) : null,
    excludes: Array.isArray(exclude) ? exclude.filter((g): g is string => typeof g === "string") : [],
  };
}

function field(obj: unknown, key: string): unknown {
  return obj && typeof obj === "object" && !Array.isArray(obj) ? (obj as Record<string, unknown>)[key] : undefined;
}
