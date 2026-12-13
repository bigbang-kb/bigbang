# From changes to pages

Turn the change set into a list of pages to update, add and delete. The aim is to rewrite as few pages as possible and still leave the knowledge base true.

## 1. Pages that cite a changed file

For every modified, deleted or renamed file, find the pages in `.bigbang/provenance.json` that cite it:
- an entry with the same `source` and `path`; or
- an entry citing a folder that contains the file.

Mark each such page **update**, with the reason "cites `<source>:<path>`".

## 2. New files nobody cites yet

Added files aren't in provenance yet. Classify each one with the survey checklist in `<bigbang>/references/sources.md`, and mark the pages it belongs to:

| New file looks like | Pages |
|---|---|
| A migration, schema change, ORM model | `data/<db>.md` for the database that source owns; the source's component page |
| A CI workflow, Jenkinsfile, pipeline config | `build-and-deploy.md`; the component page (build section) |
| A Dockerfile, compose file | `build-and-deploy.md`; the component page |
| An API spec, router, controller, handler | `apis/<name>.md` for that API (or a **new** API page, if it's a new API); the component page |
| A gateway config | The gateway's `apis/` page; `architecture.md` if it routes to a service that wasn't routed before |
| A message producer or consumer, topic config | `architecture.md` (communication); the component page |
| IaC: Terraform, Helm, k8s, Ansible | `infrastructure.md`; `build-and-deploy.md` if it changes how deploys work |
| An alert rule, dashboard, log config, SLO | `operations.md` |
| An ADR | `decisions.md` |
| A runbook | `operations.md` |
| Setup or contributing docs | `development.md` |
| Other docs | The page(s) the doc is about |
| A new top-level folder with a build manifest (a new service or module in a monorepo) | The component page; `architecture.md`; at `deep` depth, a **new** module page |
| Other source code | The component page; its module page at `deep` depth |
| Tests only | The component page (testing), only if the change adds a new kind of test or a new way to run tests |

Ignore files that only change formatting, lock files, or generated output.

## 3. Sources changed as a whole

For URL, MCP, package and command sources, and for git sources whose old commit couldn't be fetched: mark **update** for every page whose frontmatter `sources` list contains the source id.

## 4. Changes to the T0

Apply the table in `change-detection.md` § T0:
- **source added:** pages to **add**;
- **source removed:** pages to **delete** (pages built only from that source) or **update** (pages that also cite other sources);
- **key changes:** the pages named there.

## 5. Cascade: summary pages

Summary pages draw on the others. Update them only when their inputs really changed, so one small change doesn't ripple through the whole knowledge base.

| Page | Update when |
|---|---|
| `index.md` | Pages were added, removed or renamed. A page's `summary` changed. Or the project description, team, owners or links changed in T0. |
| `overview.md` | Something users or the business would notice: a component or API added or removed, a new capability or user journey, a changed business rule. Or the project description changed. |
| `architecture.md` | A component added or removed. Communication changed: new or removed calls, topics, gateway routes or shared databases. A main flow's cited files changed. |
| `glossary.md` | Updated pages introduce new domain terms or technical terms that need explaining. Or the T0 glossary changed. |
| `open-questions.md` | Always re-check the questions whose sources changed: remove answered ones, add new gaps and contradictions. |
| `sources.md` | Always: new revisions, statuses, failures. |
| `changelog.md` | Always, when anything changed: one new entry at the top. |

## 6. Project skill

Refresh `skills/<slug>/SKILL.md`, and the installed copy, when any of these changed:
- the component list: added, removed or renamed;
- an API or database page added or removed (the description names them);
- the opening of `overview.md` (the skill's project summary);
- `assistant.*` or `project.name` in T0;
- an example question that refers to something removed or renamed.

## 7. HTML

When `knowledgebase.html` is true, rebuild the HTML for every page written, added or deleted. Rebuild `assets/nav.js` when pages were added, removed or retitled.

## 8. Sanity check before planning

- **Large change:** if more than 60% of pages are marked, recommend a fresh `/bigbang` in the plan. More than half the sources changed counts too. The user decides; unattended runs never rebang.
- **Empty update list:** if nothing is marked but the change set isn't empty (every change was excluded or cosmetic), only update `sources.md`, the state, and a short changelog entry, e.g. "No changes affecting the knowledge base." Or skip the entry if nothing user-visible happened.
