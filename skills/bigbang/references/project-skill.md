# Writing the project skill

Fill `<skill>/templates/project-skill.SKILL.md` and write the result to `<root>/skills/<slug>/SKILL.md`. That file is the master copy. Step 7 installs a copy of it into the AI tool.

The skill is plain markdown in the open Agent Skills format: a `SKILL.md` with `name` and `description` frontmatter. That makes it usable by any tool that supports skills.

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
| `{{components_table}}` | A markdown table of component \| what it does \| KB page, one row per component in `architecture.md`. KB page links use `{{kb_path}}/components/<id>.md`. |
| `{{example_questions}}` | 5–8 bullet questions this KB can answer well, each naming real things from the KB. E.g. "Which alert fires when the orders queue backs up, and what's the runbook?" Pick questions across architecture, APIs, data, deploy and ops, and include at least two a non-technical person would ask (what the product does, what happens in a business situation). |

Step 7 recomputes `{{kb_path}}` and `{{root_path}}` for the installed copy.

## The description

Tools use the description to decide when to load the skill on their own, so it must name the things people will mention. Use this pattern:

> Expert on the {{name}} project ({{one-line what it does}}), for technical and non-technical questions alike. Knows what it does for users and the business, its components ({{component names}}), APIs ({{api names}}), data ({{database/table highlights}}), build and deployment ({{CI/registry/infra highlights}}) and operations ({{monitoring highlights}}). Use when working in or asking about {{name}}, {{component names}}, or {{2–4 key glossary terms}}.

Keep the names exact: repo, service, package and API names as they appear in the KB.

## Check before moving on

- The frontmatter is valid YAML. Quote the description if it contains `: ` or starts with a special character.
- No `{{` remains anywhere in the file.
- Every link in the components table resolves from the master copy's folder.
