# The knowledge base

Every bigbang knowledge base has the same layout. That is what lets the project skill, `/gravity`, the phase-2 universe agents and other tools work with any project. **Don't rename, merge or add top-level pages.** Project-specific material goes inside the pages below, or in the sub-folders.

## Who reads it

Assume a mixed audience. AI assistants read the knowledge base, and so do people across the organization:
- engineers;
- product owners;
- business analysts;
- support and operations;
- new joiners from any discipline.

So every page is layered:
- **Plain language first.** `index.md`, `overview.md` and the opening paragraph of every page must make sense to someone non-technical. Say what something does and why it matters to users or the business, before how it is built. Avoid jargon there. If a technical term is unavoidable, explain it in a few words or link it to `glossary.md`.
- **Technical depth after.** The sections below the opening go as deep as the sources allow, for engineers and AI tools.

## Layout

```
knowledgebase/
  index.md               Start here. What the project is, and a map of every page.
  overview.md            Purpose, users, capabilities, tech stack, system context diagram.
  architecture.md        Components, how they communicate, main flows, deployment view.
  components/<id>.md     One per code source (repos group, plus any other source that is code).
  components/<id>/<module>.md   deep only: one per significant module of a component.
  apis/<name>.md         One per API: a spec, a gateway config, or an undocumented API found in code.
  data/<name>.md         One per database/schema.
  build-and-deploy.md    Pipelines, artifacts, registries, environments, release flow.
  infrastructure.md      Hosts, VMs, clusters, networking, managed services, per environment.
  operations.md          Logging, dashboards, alerts, SLOs, runbooks, on-call.
  development.md         Local setup, conventions, testing, contributing.
  decisions.md           Architecture decisions (ADRs) and other recorded decisions.
  glossary.md            Project terms.
  sources.md             Every source: where it came from, revision, what was read, failures.
  open-questions.md      What bigbang could not determine, and contradictions found.
  changelog.md           What changed in the project, run by run, newest first.
  manifest.json          Machine-readable index of all pages.
```

**Page names:**
- `<id>` is the T0 source id.
- `<name>` in `apis/` and `data/` is a short slug, e.g. `catalog-api`, `public-gateway`, `orders-db`.

**A page with nothing to say.** When there is no source material for a whole page, still create it. Keep the frontmatter and a one-line body: `No sources describe this yet. See [open questions](open-questions.md).` Every KB having every page keeps the layout predictable.

`apis/` and `data/` may be empty folders when there are no APIs or databases. Mention that in `open-questions.md`.

## Page format

Every `.md` page starts with frontmatter:

```yaml
---
title: Catalog API
summary: TypeScript/Express service that owns books, authors and stock; serves /books and /authors.
sources: [catalog-api, platform, catalog-db]   # source ids this page draws on
updated: 2026-12-13                            # date of the run that wrote it
---
```

**`summary`** is one sentence. The project skill and the universe use it to choose which page to open, so make it specific.

Quote `title` and `summary` in double quotes whenever they contain `: `, `#`, or start with a special character. Otherwise the frontmatter isn't valid YAML.

**Body:**

- **Opening.** Start with `# <title>` and a 2–4 sentence opening that answers "what is this and why does it matter", in plain language a non-technical reader can follow.
- **Sections.** Use `##` sections in the order given below for that page type. Leave out a section that has no source material. For important missing sections, add an entry to `open-questions.md`.
- **Prefer tables and lists to prose** for things people look up: endpoints, tables, env vars, alerts, pipeline stages.
- **Diagrams.** Use Mermaid (when `diagrams: mermaid`) in fenced ```` ```mermaid ```` blocks. Keep them small, 5–15 nodes. Use the real names from the sources.
- **Links between pages** are relative markdown links, e.g. `[orders DB](../data/orders-db.md)`. Link generously: every component, API, table or pipeline mentioned should link to its page.

## Human notes

People may add their own notes to any page, wrapped in markers:

```markdown
<!-- human -->
Note from the team: the nightly export job is being retired in Q1; don't build on it.
<!-- /human -->
```

- Never write these markers yourself.
- `/gravity` keeps every human block, in the same section, whenever it rewrites a page.
- If a fresh `/bigbang` rebuild is about to replace pages that contain human blocks, follow the rebuild steps in `SKILL.md`, so the notes aren't lost.

## Citations

**Every fact needs a citation.** Put it at the end of the sentence, list item or table row:

```
[<source-id>:<path>#L<start>-L<end>]   a range of lines
[<source-id>:<path>#L<line>]           one line
[<source-id>:<path>]                   a whole file or folder
[T0:<dotted.key>]                      something stated in the T0 itself
```

**Paths** are relative to the source root, using forward slashes. For a local source pointing at a single file, the path is that file's name.

**Inferences** are conclusions not stated directly in any source. Write them as `(inferred from [..], [..])`.

**When sources disagree,** describe both with citations, and add the conflict to `open-questions.md`. For example, the OpenAPI spec lists an endpoint that the router doesn't implement.

## What each page contains

**index.md**
1. What the project is, in 2–3 sentences, from `project.description` and the READMEs.
2. **Start here:** links to `overview.md`, `architecture.md` and `development.md`.
3. **Map:** a table of every page in the KB (link | summary), grouped as:
   - Understand;
   - Components;
   - APIs;
   - Data;
   - Build and run;
   - Reference (changelog, decisions, glossary, sources, open questions).
4. **Project facts:** team, owners and links from T0.
5. A line saying when it was generated, at what depth, and from how many sources, plus "kept up to date by /gravity", linking to `changelog.md`.

**overview.md** (written for non-technical readers first)
- Purpose
- Users and consumers
- Capabilities: what the system does, as a list
- How it works, in plain terms: the main user or business journeys, step by step, without technical terms, e.g. "A customer searches, adds books to the basket, pays; the warehouse is told to ship". Name the business rules visible in the sources, with citations.
- Tech stack: a table of layer | technology | where
- System context diagram: the project, its users, and external systems
- Environments: a list, if known

**architecture.md**
- Components: a table of component | kind (service, UI, library, worker, job) | language | responsibility | page link
- Communication: sync/async calls, protocols, the gateway, shared databases; a diagram of components and their calls
- Main flows: 2–5 key user or business flows as Mermaid sequence diagrams, each with numbered steps and citations
- Deployment view: what runs where, linking to `infrastructure.md`
- Cross-cutting concerns: auth, config, logging, error handling

**components/\<id\>.md**
- Responsibility
- Structure: important folders and files and what they do
- Entry points and interfaces: APIs it serves, events it consumes and produces, CLI commands
- Dependencies: other components, databases, external services, key libraries
- Configuration: a table of env var/key | purpose | default — names only, never secret values
- Build, run and test: commands from manifests and CI
- Publishes: the packages and images it produces
- Notes and gotchas: from T0 `notes`, READMEs and TODOs that matter

**apis/\<name\>.md**
- Overview: style (REST, GraphQL, gRPC, events), base URL/path, version, auth
- Operations: a table of method | path | purpose | owner component
- Gateway exposure: public route → upstream, plugins (auth, rate limits, CORS), per environment
- Main models: important request/response shapes, briefly
- Consumers: who calls it, from code or config
- Differences between spec and implementation, if any

**data/\<name\>.md**
- Overview: engine, owner component(s), how the schema is managed
- Tables: table | purpose | key columns
- ER diagram: a Mermaid `erDiagram` of the main tables
- Migration history: a table of version | date if known | change
- Access: which components read and write which tables

**build-and-deploy.md**
- Pipelines: per pipeline — trigger | stages | outputs, with a diagram when there are several stages
- Artifacts: a table of artifact | kind (image, package, bundle) | produced by | published to
- Registries: from the `registries` sources and CI publish steps
- Environments and promotion: how a change reaches each environment
- Required secrets and variables: names only
- Release and versioning

**infrastructure.md**
- Runtime: per environment, what runs where (VMs, clusters, serverless, managed services)
- Infrastructure as code: tools, where the code lives, how it is applied
- Networking: ingress, gateway, DNS names, ports
- Managed services: databases, queues, caches, storage
- Diagram: a deployment diagram

**operations.md**
- Logging: where logs go, indexes and sources, the useful fields
- Dashboards: a table of dashboard | what it shows | link or path
- Alerts: a table of alert | condition | severity | meaning | runbook
- SLOs
- Runbooks: summaries with links to the full source
- On-call and escalation: from T0 links and docs

**development.md**
- Prerequisites
- Getting started: clone, configure, run each component locally
- Running tests
- Conventions: code style, branching, commits, PR rules from CONTRIBUTING and config files
- Useful scripts

**decisions.md**
A table of ADR | status | date | decision in one line | link. Then a short paragraph per accepted decision that still shapes the code.

**glossary.md**
A table of term | meaning | where it appears.
- T0 `glossary` entries come first, cited `[T0:glossary.<term>]`.
- Then terms found in the sources: domain words, acronyms and internal names.
- Include the technical terms the plain-language pages link to, explained for non-engineers.

**sources.md**
- A table of id | group | from | revision | status (read / skipped / failed) | files read.
  - `from` is redacted if it contains credentials.
- Then, per failed or skipped source, the reason.

**open-questions.md**
A numbered list. Each item:
- what is unknown or contradictory;
- the sources involved, with citations;
- who could answer, if the owners are known.

This page is valuable: it tells the team what to document.

**changelog.md**
What changed in the project, written for everyone: product and business readers as well as engineers. Newest entry first. Never rewrite or delete past entries; only add a new one at the top.

- **bigbang** writes the first entry:

  ```markdown
  ## 2026-12-13 (bigbang)

  Knowledge base created from 19 sources at standard depth.
  ```

- **`/gravity`** adds an entry on every run that changed something:

  ```markdown
  ## 2026-12-20 (gravity)

  **What changed in the project**
  - Customers can now cancel an order before it ships. orders-service has a new
    cancel endpoint, and stock is returned to the catalogue. [orders-service:app/main.py#L80-L104]
  - The public gateway now allows 120 order requests per minute (was 60). [platform:gateway/kong.yaml#L31]

  **Pages updated:** [Orders Service](components/orders-service.md), [Orders API](apis/orders-api.md), [Overview](overview.md)
  **Pages added:** none · **Pages removed:** none
  **Sources:** orders-service `a1b2c3d → e4f5a6b`, platform `9f8e7d6 → 1a2b3c4`
  ```

**What changed in the project** leads with the effect on users or the business, in plain language, then the technical detail. Every item has a citation.

## Depth

| Depth | Effect on the KB |
|---|---|
| `quick` | All pages exist, but are shorter. Components cover responsibility, structure and build/run. APIs list operations from specs only. Data lists tables only. One main flow. |
| `standard` | Everything above. |
| `deep` | Like `standard`, plus `components/<id>/<module>.md` for each significant module. Also: all main flows, a full migration history, and spec-vs-implementation checks for every API. |

## manifest.json

Written last. The format:

```json
{
  "bigbang": 1,
  "project": { "name": "Sample", "slug": "sample", "description": "..." },
  "generated": "2026-12-13T10:42:00Z",
  "depth": "standard",
  "pages": [
    {
      "path": "components/catalog-api.md",
      "title": "Catalog API",
      "summary": "TypeScript/Express service that owns books, authors and stock.",
      "kind": "component",
      "sources": ["catalog-api", "platform"],
      "hash": "sha256:…"
    }
  ],
  "sources": [
    { "id": "catalog-api", "group": "repos", "revision": "sha256:…", "status": "read" }
  ]
}
```

`kind` is one of:

| `kind` | Pages |
|---|---|
| `index` | `index.md` |
| `overview` | `overview.md` |
| `architecture` | `architecture.md` |
| `component` | `components/<id>.md` |
| `module` | `components/<id>/<module>.md` (deep only) |
| `api` | `apis/<name>.md` |
| `data` | `data/<name>.md` |
| `build` | `build-and-deploy.md` |
| `infrastructure` | `infrastructure.md` |
| `operations` | `operations.md` |
| `development` | `development.md` |
| `decisions` | `decisions.md` |
| `glossary` | `glossary.md` |
| `sources` | `sources.md` |
| `questions` | `open-questions.md` |
| `changelog` | `changelog.md` |

`hash` is the SHA-256 of the page file exactly as written. `/gravity` compares it with the file on disk to notice hand edits. Compute it after the page is final.

## The .bigbang folder

```
.bigbang/
  state.json             run state (below)                              committed
  provenance.json        page → cited files with hashes (below)         committed
  T0.last.yaml           byte-for-byte copy of T0 at the last
                         completed run; /gravity diffs T0 against it    committed
  inventory/<id>.json    file list with hashes, for local sources
                         that are not in a git work tree                committed
  .gitignore             contains: cache/ and notes/
  cache/                 clones and snapshots                           not committed
  notes/                 working notes                                  not committed
```

The committed files are all `/gravity` needs. Anyone who checks out the project folder can run it, on any machine.

**inventory/\<id\>.json.** Every file read from the source after excludes, with its hash:

```json
{
  "source": "handbook",
  "revision": "sha256:…",
  "files": {
    "adr/0001-split-services.md": "sha256:…",
    "runbooks/orders-queue-backlog.md": "sha256:…"
  }
}
```

Git sources don't need one: `/gravity` uses `git diff` between revisions.

## .bigbang/state.json

```json
{
  "bigbang": 1,
  "status": "complete",
  "started": "2026-12-13T10:30:00Z",
  "finished": "2026-12-13T10:42:00Z",
  "t0_hash": "sha256:…",
  "slug": "sample",
  "depth": "standard",
  "completed_steps": [1, 2, 3, 4, 5, 6, 7, 8, 9],
  "sources": {
    "catalog-api": {
      "group": "repos",
      "kind": "local",
      "revision": "sha256:…",
      "status": "read",
      "files_read": 23
    },
    "wiki": {
      "group": "docs",
      "kind": "mcp",
      "status": "failed",
      "reason": "MCP server 'confluence' not connected"
    }
  },
  "install": {
    "tool": "claude-code",
    "path": ".claude/skills/sample"
  },
  "history": [
    { "run": "bigbang", "finished": "2026-12-13T10:42:00Z", "summary": "Knowledge base created from 19 sources.", "pages": 22 },
    { "run": "gravity", "finished": "2026-12-20T05:03:00Z", "summary": "Order cancellation; gateway limit raised.", "pages": 3 }
  ]
}
```

**Fields:**
- **`status`** is one of:
  - `in-progress`: a bang is running or was interrupted;
  - `updating`: a gravity run is in progress or was interrupted;
  - `complete`.
- **`kind`** is one of:
  - `local`: a local path not in a git work tree;
  - `local-git`: a local path inside a git work tree;
  - `git`;
  - `url`;
  - `mcp`;
  - `package`;
  - `command`;
  - `inner`.
- **`revision`** depends on the kind:
  - `git`: the commit SHA;
  - `local-git`: the commit SHA, with `-dirty` added when there were uncommitted changes;
  - all other kinds: `sha256:` plus a content hash.
- **`t0_hash`** is the SHA-256 of the T0 file's bytes. `/gravity` uses it to notice that T0 itself changed.
- **`install.path`** is relative to the folder the tool was running in, or absolute. It is `null` if not installed.
- **`history`** gets one entry per completed run, oldest first. `pages` is the number of pages written or changed in that run.

**Write the revisions last during gravity.** During a `/gravity` run, source revisions, `t0_hash`, `T0.last.yaml`, inventories and provenance are updated only in its final step. An interrupted gravity run therefore leaves the last completed state in place, and running it again is always safe.

## .bigbang/provenance.json

For each KB page: the source files it cites, with each file's hash at the time of the run. `/gravity` uses this to find which pages a change affects.

```json
{
  "components/catalog-api.md": [
    { "source": "catalog-api", "path": "src/routes/books.ts", "hash": "sha256:…" },
    { "source": "catalog-api", "path": "package.json", "hash": "sha256:…" }
  ]
}
```

**How to build it:**
- Collect the cited `source:path` pairs from each page.
- Hash each file once. Use the same tool as the content hash in `sources.md`.
- For MCP, URL, command and package sources, use the snapshot file in `.bigbang/cache/<id>/` as the path.
