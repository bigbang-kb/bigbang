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
  components/<id>.md     One per component (see "Components" below): each deployable
                         unit of code (api, batch, service, frontend, library, other)
                         in a project source. Config repos (gateway, access policy,
                         database, deployment) don't get their own page; they appear
                         on the pages they configure.
  components/<id>/<module>.md   deep only: one per significant module of a component.
  apis/<name>.md         One per API: a spec, a gateway config, or an undocumented API found in code.
  data/<name>.md         One per database/schema.
  build-and-deploy.md    Pipelines, artifacts, registries, environments, release flow.
  infrastructure.md      Hosts, VMs, clusters, networking, managed services, and the
                         deployment inventory, per environment and site.
  security.md            Who can call what and how they prove who they are.
  operations.md          Logging, dashboards, alerts, batch schedules, runbooks, on-call,
                         and the live systems the assistant can look things up in.
  platforms.md           Other teams' libraries and platforms this project uses (shared sources).
  development.md         Local setup, conventions, testing, contributing.
  decisions.md           Architecture decisions (ADRs) and other recorded decisions.
  glossary.md            Project terms.
  sources.md             Every source: where it came from, revision, what was read, failures.
  open-questions.md      What bigbang could not determine, and contradictions found.
  changelog.md           What changed in the project, run by run, newest first.
  manifest.json          Machine-readable index of all pages.
```

**Page names:**
- `<id>` in `components/` is the component id (below).
- `<name>` in `apis/` and `data/` is a short slug, e.g. `catalog-api`, `public-gateway`, `orders-db`.

## Components

A **component** is a deployable unit of code: something with its own build file, Dockerfile, deployment or entry point. A source holds one component (a typical repo) or several (a monorepo, e.g. `services/*` or `src/*` each with its own Dockerfile). Find them in the survey; never write one page for a whole monorepo.

**Component id:**
- the source id, when the source has exactly one component;
- otherwise the component's folder name, e.g. `checkoutservice` for `src/checkoutservice`;
- prefixed with the source id and `-` when two sources would give the same id, e.g. `shop-frontend`.

Parts of a component that aren't deployed on their own (modules, packages inside it) are not components; at `deep` depth they get module pages.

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

**Conventions** from the T0 are cited `[T0:conventions.<n>]`, numbered from 1. Corrections in `notes` are cited by their key, e.g. `[T0:sources.project.parcel.per_repo.booking-api-v1.notes]`.

**When sources disagree,** describe both with citations, and add the conflict to `open-questions.md`. For example, the OpenAPI spec lists an endpoint that the router doesn't implement. This includes docs **inside** a code repo: a README that says "11 services" when there are 12 is a contradiction too. Code and config win over prose.

**Check the citations** before writing `manifest.json`:
1. **Mechanically,** for every citation: the source id exists, the path exists at the recorded revision, and the line range lies within the file. Use a script if your tool can run one.
2. **By reading,** for a sample of about 15 citations spread over the pages (more on large KBs): open the cited lines and confirm they say what the sentence claims.

Fix every failure before going on. A KB whose citations don't hold up is worse than one with fewer facts.

## What each page contains

**index.md**
1. What the project is, in 2–3 sentences, from `project.description` and the READMEs.
2. **Start here:** links to `overview.md`, `architecture.md` and `development.md`.
3. **Map:** a table of every page in the KB (link | summary), grouped as:
   - Understand;
   - Components, sub-grouped by inferred role (APIs, batch jobs, front ends, services, libraries, other) when there are more than ~10;
   - APIs;
   - Data;
   - Build and run (build-and-deploy, infrastructure, security, operations, development, platforms);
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
- Environments: a list with their sites, from T0 `environments` and the sources. When the T0 has no `environments`, infer them from CI deploy jobs, IaC and docs (e.g. a PR preview namespace, a release cluster), mark them `(inferred)`, and cite each.

**architecture.md**
- Components: a table of component | role (inferred: api, batch, service, frontend, library, other) | exposure (external, internal, none) | language | responsibility | page link. With many components, one table per role. Use `other` for deployed things that aren't part of the product, such as a load generator or test harness, and say what they are.
- Communication: sync/async calls, protocols, the gateway, shared databases; a diagram of components and their calls
- Main flows: 2–5 key user or business flows as Mermaid sequence diagrams, each with numbered steps and citations
- Deployment view: what runs where, linking to `infrastructure.md`
- Cross-cutting concerns: auth (link to `security.md`), config, logging, error handling, and the shared libraries that provide them (link to `platforms.md`)
- Conventions: the T0 `conventions` that shape the architecture, cited

**components/\<id\>.md**
- Responsibility
- What it is: role, exposure, and the evidence, e.g. "An external API (inferred from its OpenAPI spec and the public route in booking-api-gw)". Wrong inferences are corrected by T0 `notes`, which win. For a component in a monorepo, also its source and folder, e.g. "`src/checkoutservice` in microservices-demo".
- Structure: important folders and files and what they do
- Entry points and interfaces: APIs it serves, events it consumes and produces, CLI commands; for a batch job, its trigger and schedule
- Dependencies: other components, databases, external services, key libraries (shared libraries link to `platforms.md`)
- Related sources: a table of source | what it holds for this component (gateway config, access policy, database migrations, deployment) | link, so the config repos of a component are found from its page
- Configuration: a table of env var/key | purpose | default — names only, never secret values
- Build, run and test: commands from manifests and CI
- Publishes: the packages and images it produces
- Where it runs and how to observe it: a table per environment (and site) of hosts, cluster or namespace | how it is deployed | gateway route | log identifiers (index, source, service name) | dashboards and alerts. Name the live system for each (by its T0 id) and its link for that environment when the T0 has one. This is what lets the assistant go from a question to the right log search or host. When many components are deployed the same way (typical in a monorepo), don't repeat the table: link to the deployment inventory in `infrastructure.md` and keep only what is specific to this component, such as its log identifiers.
- Notes and gotchas: from T0 `notes`, READMEs and TODOs that matter

**apis/\<name\>.md**
- Overview: style (REST, GraphQL, gRPC, events), base URL/path, version, auth
- Operations: a table of method | path | purpose | owner component
- Gateway exposure: public route → upstream, plugins (auth, rate limits, CORS), per environment
- Access: who may call it (clients, scopes, roles), how callers authenticate, per environment; from access-policy and gateway sources. Link to `security.md`.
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
- Registries: where artifacts are published, from build files and CI publish steps
- Environments and promotion: how a change reaches each environment
- Required secrets and variables: names only
- Release and versioning

**infrastructure.md**
- Runtime: per environment, what runs where (VMs, clusters, serverless, managed services)
- Deployment inventory: a table of component | environment | site | hosts, cluster or namespace | deployed by (Chef role, Habitat service group, Helm release, pipeline job), each row cited. Inferred from deployment configs; where a hand-kept inventory in `docs` disagrees, show the config's version and add the conflict to `open-questions.md`. Rows may group components that are deployed identically ("all services").
- Deployment options: opt-in variants of the deployment that are neither environments nor components, e.g. Kustomize components, Helm values flags, Skaffold or Maven profiles, feature toggles in deploy config. A table of option | what it changes | how to enable it. Include the steps for the important ones when the sources give them.
- Infrastructure as code: tools, where the code lives, how it is applied
- Networking: ingress, gateway, DNS names, ports
- Managed services: databases, queues, caches, storage
- Diagram: a deployment diagram

**security.md**
- In plain terms: who and what can use the project's APIs and portals, and how they prove who they are
- Authentication: mechanisms per entry point (OAuth/OIDC, API keys, mTLS, sessions), identity providers, token lifetimes when stated
- Access per API: a table of API | client or role | allowed operations or scopes | environment, from access-policy, gateway and code sources
- Internal and external exposure: what is reachable from outside, and through which route
- Certificates and secrets handling: which components need certificates or secrets and where they come from (names, issuers, expiry dates if stated). Never key or certificate material, never secret values.
- Risks noticed: security-relevant facts seen in the sources, such as SQL built from strings, a superuser database login, plaintext traffic carrying card or personal data, outdated TLS settings, personal data in logs, secrets passed as plain config. State the fact and cite it; don't rate severity or speculate about exploits. List each one in `open-questions.md` too, so the team can confirm or dismiss it.
- Shared security libraries and platforms in use: link to `platforms.md`

**platforms.md**
One section per `shared` source the project uses:
- What it is, in one or two plain sentences
- Who uses it: a table of component | version | evidence, e.g. `pay-api | 2.3.1 | [pay-api:pom.xml#L42]`. Say which version was read (and its tag), which components are behind it, and if a newer release exists.
- How this project uses it: which parts of its API or config, citing this project's code and the shared source at the version read
- Conventions it imposes on this project, e.g. a log format, required headers, gateway config structure
- Owner and where to ask, if known
- Its own knowledge base: if the hub has a bigbang project for it (a `projects/<slug>/` with the same source), link to it and say its skill can be asked directly
Then a section **Available but not used by this project:** the `shared` sources (often from a base T0) that no repo depends on, one line each. They were not read.

If there are no `shared` sources, the page lists the external platforms the project depends on as found in the code, briefly, and says they are not read.

**operations.md**
- Logging: where logs go, indexes and sources, the useful fields
- Dashboards: a table of dashboard | what it shows | link or path
- Alerts: a table of alert | condition | severity | meaning | runbook
- SLOs
- Batch jobs and schedules: a table of job | what it does | schedule or trigger | depends on | on failure, citing code, scheduler definitions and docs
- Runbooks: summaries with links to the full source
- On-call and escalation: from T0 links and docs
- Live systems: a table of T0 `live` id | what it is for | how the assistant reaches it (MCP, command, links only) | links per environment, from the T0. Say that the assistant can look things up in them at question time.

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
- A table of id | section | from | revision | status (read / skipped / failed) | files read. Repos from a collection are listed under a row for the collection (its `from`, repo count, filter).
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
      "hash": "sha256:…",
      "component": {
        "source": "catalog-api",
        "path": ".",
        "role": "api",
        "exposure": "external",
        "related": [
          { "source": "catalog-gw", "as": "gateway-config" },
          { "source": "catalog-db", "as": "database" }
        ],
        "deployed": [
          { "env": "prod", "site": "eu-1", "where": "cluster shop-prod, namespace catalog" }
        ],
        "evidence": [
          "catalog-api:openapi.yaml (OpenAPI spec)",
          "platform:gateway/kong.yaml#L12 (public route /books)"
        ],
        "corrected_by": null
      }
    }
  ],
  "sources": [
    { "id": "catalog-api", "section": "project", "revision": "sha256:…", "status": "read" }
  ]
}
```

`component` is present on `component` pages only. It records what bigbang **inferred** (see "Inferring roles and relations" in `sources.md`), so the inference is visible and stable:
- `source` and `path`: the source the component lives in, and its folder in that source (`.` when the component is the whole source), e.g. `microservices-demo` and `src/checkoutservice`;
- `role`: `api`, `batch`, `service`, `frontend`, `library` or `other`;
- `exposure`: `external`, `internal` or `none`;
- `related`: the config and other sources that belong to it, with what each one holds (`gateway-config`, `access-policy`, `database`, `deployment`, `docs`, `other`);
- `deployed`: one entry per environment and site, when known;
- `evidence`: short citations for the above;
- `corrected_by`: the T0 key whose `notes` overrode an inference, or `null`.

`/gravity` keeps these values unless new evidence changes them (`impact.md`).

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
| `security` | `security.md` |
| `operations` | `operations.md` |
| `platforms` | `platforms.md` |
| `development` | `development.md` |
| `decisions` | `decisions.md` |
| `glossary` | `glossary.md` |
| `sources` | `sources.md` |
| `questions` | `open-questions.md` |
| `changelog` | `changelog.md` |

`hash` is the SHA-256 of the page file as written, with LF line endings. `/gravity` compares it with the file on disk to notice hand edits, after turning CRLF into LF, so a checkout on Windows doesn't look like an edit. Compute it after the page is final. Write every file bigbang produces with LF line endings.

## The .bigbang folder

```
.bigbang/
  state.json             run state (below)                              committed
  provenance.json        page → cited files with hashes (below)         committed
  T0.last.yaml           the T0 at the last completed run (resolved,
                         with the base merged in, when it uses extends);
                         /gravity diffs T0 against it                   committed
  inventory/<id>.json    file list with hashes, for local sources
                         that are not in a git work tree, and the page
                         list of wiki spaces read by page tree          committed
  .gitignore             contains: cache/ and notes/
  cache/                 clones and snapshots, only when the project
                         is not in a hub and BIGBANG_CACHE is not set   not committed
  notes/                 working notes                                  not committed
```

In a hub, clones and snapshots go into the shared `<hub>/.bigbang-cache/` instead, or wherever `BIGBANG_CACHE` points ("Where fetched material goes" in `sources.md`).

The committed files are all `/gravity` needs. Anyone who checks out the project folder can run it, on any machine. The cache is filled again as needed.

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

**For a wiki space read by page tree,** the inventory lists every page in the tree after `include`/`exclude`, read or not, so `/gravity` can tell new pages from known skipped ones:

```json
{
  "source": "wiki",
  "revision": "sha256:…",
  "pages": {
    "Payments/Architecture/Overview": { "id": "123456", "version": 14, "read": true, "hash": "sha256:…" },
    "Payments/Meeting notes/2026-11-03": { "id": "123999", "version": 1, "read": false, "why": "meeting notes" }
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
  "extends": null,
  "slug": "sample",
  "depth": "standard",
  "completed_steps": [1, 2, 3, 4, 5, 6, 7, 8, 9],
  "sources": {
    "catalog-api": {
      "section": "project",
      "kind": "local",
      "revision": "sha256:…",
      "status": "read",
      "files_read": 23
    },
    "wiki": {
      "section": "docs",
      "kind": "mcp",
      "status": "failed",
      "reason": "MCP server 'wiki' not connected"
    },
    "orders-gw": {
      "section": "project",
      "collection": "shop",
      "kind": "git",
      "from": "git@git.example.com:shop/orders-gw.git",
      "revision": "4f1c2d…",
      "cache": "git/git.example.com/shop/orders-gw@main",
      "status": "read",
      "files_read": 6
    }
  },
  "collections": {
    "shop": {
      "from": "https://git.example.com/projects/SHOP",
      "listed_via": "mcp",
      "listed": "2026-12-13T10:31:00Z",
      "repos": { "orders-gw": "orders-gw", "catalog-api": "catalog-api" },
      "skipped": { "old-poc": "archived", "shop-sandbox": "excluded by repos" }
    }
  },
  "install": {
    "tool": "claude-code",
    "path": "../../.claude/skills/sample"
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
- **`files_read`** counts the files whose content was used: opened, or searched with at least one match. Files that were only listed don't count.
- **`t0_hash`** is the SHA-256 of `T0.last.yaml`: the T0's bytes, or the resolved T0 when it uses `extends`. `/gravity` uses it to notice that T0 (or its base) changed.
- **`extends`** is the base file's path relative to the T0, or `null`.
- **Shared sources** also record their usage, e.g.:

  ```json
  "security-lib": {
    "section": "shared", "kind": "git", "status": "read",
    "used": true,
    "artifact": "com.example:security-lib",
    "in_use": { "pay-api": "2.3.1", "pay-batch": "2.1.0" },
    "version_read": "2.3.1", "ref_read": "v2.3.1", "latest": "2.4.0",
    "revision": "9c1e…", "cache": "git/git.example.com/projects/PLATFORM/repos/security-lib@v2.3.1"
  }
  ```

  An unused one has `"used": false`, `"status": "skipped"`, `"reason": "not used by any project repo"` and its `artifact`, so `/gravity` can notice when a repo starts using it.
- **`cache`** on a remote source is its folder in the cache, relative to the cache root (`sources.md`). It is absent for local sources, which are read in place.
- **`collection`** on a source names the collection it was expanded from; such sources also record their `from`.
- **`collections`** has one entry per collection: how and when it was listed, `repos` (repo name on the host → source id) and `skipped` repos with the reason.
- **`install.path`** is relative to `<root>` (the T0's folder), e.g. `../../.claude/skills/sample`, or absolute when no relative path exists. It is `null` if not installed.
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
- For MCP, URL, command and package sources, use the snapshot file's path inside the source's cache folder (e.g. `Payments/Architecture/Overview.md`) as the path.
