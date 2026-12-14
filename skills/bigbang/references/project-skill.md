# Writing the project skill

Fill `<skill>/templates/project-skill.SKILL.md` and write the result to `<root>/skills/<slug>/SKILL.md`. That file is the master copy. Step 7 installs a copy of it into the AI tool.

The skill is plain markdown in the open Agent Skills format: a `SKILL.md` with `name` and `description` frontmatter. That makes it usable by any tool that supports skills.

**The skill describes; it doesn't prescribe.** It tells the AI what exists (the knowledge base, the sources, the environments, the live systems) and the rules. It does not lay down an order of steps such as "read the KB, then search the logs, then find the host". The AI using it decides what a question needs. Don't add procedures to the template.

## Placeholders

| Placeholder | Value |
|---|---|
| `{{slug}}` | `assistant.name`, default `<slug>`. Lowercase letters, digits and hyphens. It must equal the skill's folder name. |
| `{{name}}` | `project.name` |
| `{{description}}` | See below. One line, at most 1000 characters, no line breaks. |
| `{{persona}}` | `assistant.persona` if set. Otherwise: "You are the {{name}} expert for everyone in the organization, from engineers to product, business and support. You explain what the project does in plain language, and its code, architecture, APIs, data, build, deployment and operations in technical depth, using the {{name}} knowledge base and citing your sources." |
| `{{generated}}` | The run date, `YYYY-MM-DD`. |
| `{{kb_path}}` | The path from this SKILL.md's folder to `<root>/knowledgebase`. For the master copy this is always `../../knowledgebase`. |
| `{{root_path}}` | The path from this SKILL.md's folder to `<root>`. For the master copy this is always `../..`. |
| `{{project_summary}}` | 2–4 sentences from `overview.md`: what it does and the main technologies. |
| `{{components_table}}` | A markdown table of component \| role \| what it does \| KB page, one row per component in `architecture.md`. KB page links use `{{kb_path}}/components/<id>.md`. With more than ~25 components, list one row per role instead (role \| count \| examples \| where they are listed), linking to `{{kb_path}}/architecture.md`, so the skill stays short. |
| `{{environments}}` | From the resolved T0 `environments`: a bullet per environment, `**<id>**: <name>, sites <sites>`. Without `environments`: the environments the KB found, or "Not stated in the T0; see `{{kb_path}}/infrastructure.md`." |
| `{{live_systems}}` | From the resolved T0 `live`: a table of system (T0 id) \| what it is for (its `notes`, or what the KB found about it) \| how to reach it \| links per environment. "How to reach it": for `mcp://<server>/<scope>`, "MCP server `<server>`, scope `<scope>`, if your tool has it connected"; for `"$ ..."`, the command; without `via`, "No access: share links and queries". Add the log identifiers per component from the KB when there are few; otherwise say they are on each component page. Without `live`: "None configured. Share links from `{{kb_path}}/operations.md` instead." |
| `{{live_policy}}` | One sentence from `safety.live`: `allow`: "You may query these read-only whenever it helps answer a question." `ask`: "Ask the user before each lookup, saying what you'll query and where." `deny`: "Don't query them; share links and ready-to-run queries instead." Omit it when there is no `live`. |
| `{{example_questions}}` | 5–8 bullet questions this KB can answer well, each naming real things from the KB. E.g. "Which alert fires when the orders queue backs up, and what's the runbook?" Pick questions across architecture, APIs, data, deploy and ops, and include at least two a non-technical person would ask (what the product does, what happens in a business situation). When there are live systems, include one that needs a lookup, e.g. "Why are orders failing in production right now?" |

Step 7 recomputes `{{kb_path}}` and `{{root_path}}` for the installed copy.

**Fill order.** Some values contain placeholders themselves: `{{components_table}}`, `{{environments}}` and `{{live_systems}}` link with `{{kb_path}}`. Fill all the other placeholders first, then `{{kb_path}}` and `{{root_path}}` last, once, so none is left behind.

## The description

Tools use the description to decide when to load the skill on their own, so it must name the things people will mention. Use this pattern:

> Expert on the {{name}} project ({{one-line what it does}}), for technical and non-technical questions alike: what it does for users and the business, its components, APIs, data, build, deployment and operations, and live lookups in {{live system names}}. Use when working in or asking about {{name}}, {{key names}}, errors or incidents in them, or {{2–4 key glossary terms}}.

Drop the "live lookups" clause when there is no `live`.

`{{key names}}` are the names people will type: the most central components, APIs and databases, **at most about 8 in total**, exact as they appear in the KB (repo, service, package and API names). Name each thing once. Aim for 400–700 characters; the full component list is in the skill body, so the description doesn't need it.

## Check before moving on

- The frontmatter is valid YAML. Quote the description if it contains `: ` or starts with a special character.
- No `{{` remains anywhere in the file.
- Every link in the components table resolves from the master copy's folder.
- No numbered "how to answer" procedure has crept in: the skill lists what exists and the rules.
