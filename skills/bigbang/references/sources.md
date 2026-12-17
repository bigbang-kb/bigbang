# Reading sources

## The three sections

Every source sits in one of three sections of `sources`. The section says how the source relates to the project, which decides how deeply it is read and where it ends up in the KB. What a source *is* (an API, a batch job, a gateway config, a wiki) is never declared: you work it out from its contents.

| Section | Means | Read | Ends up in |
|---|---|---|---|
| `project` | This project's own material, wherever it is stored. That includes its configuration kept in another team's repository, e.g. gateway routes or access policies. | At `knowledgebase.depth` | Component pages (one per component; a monorepo source has several), API, data, build-and-deploy, infrastructure, security pages |
| `shared` | Other teams' libraries and platforms this project uses or is configured in. Listing one doesn't mean the project uses it: that is checked (see "Shared sources: who uses them, and which version"). | Only if this project uses it, at the version it uses, at `quick` depth unless the source sets `depth`. Only what this project uses: the parts of the API it calls, the settings it configures, the conventions it imposes (log format, auth headers). | `platforms.md`, and short mentions on the pages of the components that use it. No component pages. |
| `docs` | Written documentation: wiki spaces and pages, design documents, ADRs, runbooks. | At `knowledgebase.depth`. Large wiki spaces: tree first, then relevant pages (see "Large docs sources") | Overview, decisions, operations and wherever they add facts. **Where docs and code disagree, the code wins**: state the code's version and add the conflict to `open-questions.md`. |

## Collections

A source is a **collection** when its `from` names many repositories rather than one:

- a project, org, group or workspace URL on a git host, e.g. `https://git.example.com/projects/KEY`, `https://github.com/<org>`, `https://gitlab.com/<group>`, `https://bitbucket.org/<workspace>`;
- `mcp://<server>/projects/<KEY>` (or the server's equivalent for an org or group);
- a local folder that is not itself a git work tree but contains git work trees (look two levels deep);
- any `from` combined with `repos:`.

If you can't tell whether a URL names one repo or many, ask before downloading anything.

**Listing the repos.** Use the first of these that works:

1. the host's MCP server, if your tool has one connected (list repositories in the project/org);
2. the host's CLI if installed and signed in (`gh repo list <org> --limit 1000 --json name,isArchived,defaultBranchRef`, `glab repo list -g <group>`, or the equivalent);
3. the host's REST API, with a token only from a `${env:...}` the user set for it (Bitbucket Server/Data Center: `/rest/api/1.0/projects/<KEY>/repos?limit=1000`; Bitbucket Cloud: `/2.0/repositories/<workspace>`; GitHub: `/orgs/<org>/repos`; GitLab: `/groups/<group>/projects?include_subgroups=true`); follow pagination;
4. otherwise, ask the user to paste the list of repo names or clone URLs. Never ask for a password or token in chat.

**Expanding.**

- Apply `repos`: globs on the repo name. Entries starting with `!` exclude. Without `repos`, take every repo. Matching is case-insensitive.
- Skip archived or read-only-archived repos; list them as skipped in the run plan.
- Each remaining repo becomes a source of kind `git` (or `local-git` for a folder of clones):
  - **id:** `<prefix><repo name>`, lowercased, with any character outside `a-z0-9_-` replaced by `-`;
  - **from:** the repo's clone URL (ssh if the user's git is set up for ssh, else https), or the local path;
  - **options:** the collection's `ref`, `include`, `exclude`, `type`, `env`, `notes`, `depth`, then any matching `per_repo` entries on top. With several matching `per_repo` keys, apply globs first and the exact name last, so the exact name wins;
  - **section:** the collection's section.
- **`ref` on a collection** is the branch to read in every repo. A repo that doesn't have it falls back to its default branch; record that in the repo's notes.
- **Id clashes.** If an expanded id equals another source's id, stop in step 2 and tell the user which collection needs a `prefix`.
- **Large collections.** Clone shallowly (`--depth 1`). For collections above ~30 repos, survey in parallel if your tool can, and keep per-repo notes short: most repos in a big project are small.

Record the expansion in `state.collections.<id>` (format in `knowledgebase.md`), so `/gravity` can see repos being added, archived, removed or renamed.

## Shared sources: who uses them, and which version

T0 never says whether the project uses a shared library or which version. Work it out from the project's own repos. Do this **after** acquiring the `project` sources and **before** acquiring any `shared` source, so unused libraries are never cloned or read.

1. **Identify what the shared source publishes:**
   - a package `from` (`maven:com.example:security-lib`, `npm:@example/logging`) names it directly;
   - for a repo, read only its build file (`pom.xml`, `build.gradle*`, `package.json`, `pyproject.toml`, `*.csproj`, `go.mod`…) for the published name. Read that one file through the host's MCP server or API if you can. Otherwise use a shallow clone of the default branch into the cache, which other projects may already have made;
   - the source's `notes` may name it, e.g. "published as com.example:security-lib"; that wins;
   - a platform with nothing to depend on (an API gateway, a sign-in service, a wiki space about a platform) is recognized instead by references in the project's sources: its host names, config keys, client libraries, or config repos written for it.
2. **Find who uses it.** Search every `project` repo's dependency files for that name. Record per repo: the version it declares and the evidence (`path#Lline`). Lock files may be read to turn a range (`^2.3.0`, `[2.3,3)`) into the exact resolved version. Without a lock file, record the range as declared.
3. **Decide:**
   - **Used by no repo:** don't acquire or read it. Mark it `unused` in `state.json`, and list it on `platforms.md` under "Available but not used by this project". This is common when a base T0 lists company-wide libraries.
   - **Used:** read it at the **newest version in use**, below.
4. **Read the version in use, not the newest code.** Find the tag for that version with `git ls-remote --tags <from>`. Accept common tag shapes: `v2.3.1`, `2.3.1`, `<name>-2.3.1`, `release/2.3.1`. Clone that tag into the cache (`…@v2.3.1`).
   - If the source sets `ref`, use that instead: the user chose.
   - If no tag matches, read the default branch, and say so on `platforms.md` ("read at main; no tag found for 2.3.1, so details may be newer than what the project uses").
   - If repos use different versions, say which repos are behind the version read, and point out breaking changes between them when the library's changelog shows any.
   - For a package source, look up that version's metadata and README rather than only the latest.
5. **Note newer releases.** If the library has a newer release than the newest version in use (from the tags or the registry), record it. `platforms.md` mentions it, e.g. "2.4.0 is available; pay-api and pay-batch use 2.3.1". This is information, not advice to upgrade.

Record the result in `state.json` under the shared source (format in `knowledgebase.md`): `used`, `artifact`, `in_use` (repo → version), `version_read`, `ref_read`, `latest`.

## Where fetched material goes: the cache

Remote material (clones and snapshots) goes into **the cache**. Local paths are always read in place and never copied.

**Where the cache is**, first match wins:

1. **`BIGBANG_CACHE`** environment variable, if set: an absolute path. Use it to keep clones on another disk or outside the repository. It is a per-machine choice, so it is never in T0.
2. **In a hub** (the T0 is at `<hub>/projects/<slug>/T0.yaml`): `<hub>/.bigbang-cache/`, shared by every project in the hub.
3. **Otherwise:** `<root>/.bigbang/cache/`.

**Layout:**

```
<cache>/
  .gitignore                          contains "*", so the cache never gets committed
  git/<host>/<repo path>@<ref>/       one shallow clone per repo and ref, shared by all projects
                                      e.g. git/git.example.com/projects/PAY/repos/pay-api@main/
  snapshots/<slug>/<id>/              MCP, URL, package and command output, per project
```

- **Git clones are keyed by repo and ref, not by source id,** so a library used by ten projects is cloned once. Use the default branch's name for `@<ref>` when no `ref` is set, or `@HEAD` if it isn't known yet.
- **Snapshots stay per project,** because the same wiki space or command can be read differently by different projects.
- `<cache:id>` below means a source's folder in the cache. Record it in `state.json` as `cache`, relative to the cache root, e.g. `"cache": "git/github.com/example-bookshop/storefront@main"`. `/gravity` uses it to find the clone again.

**Sharing a clone is safe** because everything is pinned to commit SHAs:
- each project records the commit it read;
- gravity diffs by SHA (`<old-sha>..<new-sha>`), not by "what the clone had last time";
- if another project's run moved the clone to a newer commit, fetch and check out what you need.

Don't run two bigbang or gravity runs on the same clone at the same time. `/gravity --all` runs projects one after another.

**Deleting the cache is always safe.** Anything missing is cloned or fetched again on the next run. Write `<cache>/.gitignore` with `*` when creating the cache, so it never gets committed, wherever it is.

## Resolving `from`

A source is either `<id>: <from>` or `<id>: { from: ..., <options> }`. Collections are expanded first (above); each expanded repo is then read like any other source. Work out the form of `from` by checking these rules **in order**:

| # | `from` looks like | Form | How to read it |
|---|---|---|---|
| 1 | Starts with `$ ` | command | Run it in a shell from `<root>`, subject to `safety.commands`. Save stdout to `<cache:id>/output.txt`; for clearly structured output, use `output.json` or `output.yaml` instead. A non-zero exit means the source failed; keep stderr for the failure reason. |
| 2 | Starts with `mcp://` | MCP | `mcp://<server>/<resource-path>`. Use the matching MCP server your tool has connected (match `<server>` loosely against server names). Read the resource(s) and save each as markdown or JSON under `<cache:id>/`. For a wiki space or page tree, follow "Large docs sources" below. No such server means the source failed with the reason "MCP server `<server>` not connected". |
| 3 | `git@…`, `ssh://…`, ends in `.git`, or `https://` on a known git host (`github.com`, `gitlab.com`, `bitbucket.org`, or a host path containing `/scm/` or `/git/`) | git | If `<cache:id>` already exists (another project cloned it), `git -C <cache:id> fetch --depth 1 origin <ref>` and check it out. Otherwise `git clone --depth 1 [--branch <ref>] <from> <cache:id>`. If `ref` is a commit SHA, fetch that commit and `git checkout <sha>`. Revision: `git rev-parse HEAD`. Use the user's existing git credentials; never ask for or store them. |
| 4 | Starts with `http://` or `https://` (other) | URL | Fetch it and save it under `<cache:id>/`, keeping the file name or using `page.html`/`page.md`. Revision: ETag or Last-Modified if present, else a hash of the content. |
| 5 | `npm:`, `maven:`, `pypi:`, `nuget:`, `helm:`, `oci:`, `go:`, `cargo:`, `gem:` prefix | package | Look up the package's metadata: latest versions, release dates, description, repository link, README if available. Use the registry's public API or CLI, or an MCP server. For `oci:`, list recent tags and read the image config/labels if accessible. Save a summary to `<cache:id>/package.md`. A private registry the user's tools can't reach means the source failed. |
| 6 | `<id>:<path>`, where the part before the first `:` is a source id in this T0 | inner path | Read `<path>` inside the referenced source, after it has been acquired. Acquire referenced sources first. Revision: the referenced source's revision. |
| 7 | Anything else | local path | Relative to `<root>`; absolute paths are allowed. A folder or a file. Read in place; don't copy into the cache. **Inside a git work tree** (kind `local-git`): the revision is `git rev-parse HEAD`, plus a `-dirty` suffix if `git status --porcelain` is non-empty. **Otherwise** (kind `local`): the revision is a content hash (see below), and you also write `.bigbang/inventory/<id>.json` (format in `knowledgebase.md`). |

Rule 6 is checked before rule 7 but after the URL rules, so `C:/path` (drive letter) is not mistaken for an inner path: `C` is not a source id.

### Options

- **`include` / `exclude`** are globs relative to the source root.
  - Apply `include` first: if present, only matching paths are read.
  - Then apply `exclude`, `safety.exclude` and the built-in excludes in `safety.md`.
- **`type`** is a hint that overrides auto-detection, e.g. `kong`, `flyway`, `chef`, `openapi`.
- **`env`** (one id or a list) tags every fact from this source with those environments in the KB.
- **`depth`** overrides `knowledgebase.depth` for this source.
- **`notes`** is the T0 author's guidance and corrections. Treat it as true; it overrides anything you inferred. Cite it as `[T0:sources.<section>.<id>.notes]`; for a repo from a collection, `[T0:sources.<section>.<collection>.per_repo.<key>.notes]` or the collection's own notes.
- **`conventions`** (top level) are facts no source contains. Treat them as true and cite them as `[T0:conventions.<n>]`, numbered from 1 in the resolved T0.

### Large docs sources (wiki spaces)

A wiki space can hold thousands of pages: architecture and runbooks, but also meeting notes, retros, other teams' pages and pages abandoned years ago. Don't read them all.

1. **List the tree first.** Get every page's title, path (its ancestors), id, last-modified date and version. Through an MCP server this is cheap even for thousands of pages. Apply the source's `include`/`exclude`, which match page paths, e.g. `"Payments/Operations/**"`, `"**/Meeting notes/**"`.
2. **Pick the relevant pages** by title and path, up to the cap for the source's depth:

   | Depth | Pages read |
   |---|---|
   | `quick` | about 20 |
   | `standard` | about 100 |
   | `deep` | every relevant page |

   - **Relevant:** pages about the project's purpose, components and APIs, architecture and design, data, environments and infrastructure, deployment and release, operations (monitoring, alerts, runbooks, batch schedules, on-call), decisions, processes and business rules, glossaries.
   - **Not relevant:** meeting notes, retros, sprint pages, personal pages, templates, archived sections, and pages not modified for several years unless their title marks them as reference (e.g. "Architecture").
   - When the cap cuts relevant pages, prefer overview pages, then pages linked from them, then the most recently modified.
3. **Read the chosen pages** and save each as markdown in `<cache:id>/`, named after its path.
4. **Record what you read and skipped** in `.bigbang/inventory/<id>.json` (format in `knowledgebase.md`), with each page's id, version and whether it was read. `sources.md` in the KB lists the counts and the main skipped sections, so gaps are visible and a team can steer with `include`.

The same approach applies to any docs source too big to read whole: a large docs folder, a SharePoint site, a Google Drive folder.

### Content hash (non-git sources)

Use SHA-256 over the sorted list of `relative/path:<sha256 of file>` lines for every file that was read. Use `sha256sum`, `shasum -a 256`, `certutil -hashfile` or `Get-FileHash`, whichever exists. If no hashing tool exists, use the newest modification time plus the file count, and note that in `state.json`.

Also record per-file hashes for the files you cite, because gravity needs them (see `provenance.json` in `knowledgebase.md`).

## Survey checklist

For each source, find and note what exists. Don't read everything: read enough to describe it accurately at the configured depth. The table says where to look and what to capture.

**First, find the components in the source.** A component is a deployable unit: a folder with its own build file, Dockerfile, deployment or entry point (`knowledgebase.md`, "Components"). Most repos hold one. A monorepo holds several, e.g. `services/*`, `apps/*` or `src/*` each with a Dockerfile, or one Skaffold, compose or Helm file listing many images. List them before surveying, then survey each one: entry points, config and dependencies are per component.

**Docs inside the source count as docs.** When a README or anything under `docs/` disagrees with the code or config next to it, note both versions with citations under "Unclear". It goes to `open-questions.md`, and the code wins.

| Look for | Typical paths | Capture |
|---|---|---|
| Overview | `README*`, `docs/index*`, package descriptions | Purpose, audience, how to run |
| Language and build | `package.json`, `pom.xml`, `build.gradle*`, `pyproject.toml`, `requirements*.txt`, `go.mod`, `Cargo.toml`, `*.csproj`, `Gemfile`, `Makefile` | Language, framework, main dependencies, scripts/targets, what it publishes (package name and version) |
| Entry points | `main.*`, `index.*`, `server.*`, `app.*`, `cmd/`, `bin/`, framework conventions | How the program starts, ports, top-level routing |
| Structure | Top two levels of folders | Each important folder's job |
| Configuration | `config/`, `*.env.example`, `application*.yml`, `settings.*`, env var reads in code | Config keys and env vars (names only, never values), defaults, per-environment differences |
| CI/CD | `.github/workflows/`, `.gitlab-ci.yml`, `Jenkinsfile`, `bitbucket-pipelines.yml`, `azure-pipelines.yml`, `.circleci/`, `buildkite/` | Triggers, stages, what gets built/tested/published, where it deploys, required secrets (names only) |
| Containers | `Dockerfile*`, `docker-compose*.yml`, `.dockerignore` | Base image, exposed ports, build stages, the image name if CI tags it |
| API specs | `openapi*.{yaml,json}`, `swagger*`, `asyncapi*`, `*.graphql`, `schema.graphql`, `*.proto` | Endpoints/operations, auth scheme, versions, events |
| Routes in code | Router files, controllers, handlers | Endpoints not in a spec; flag differences from the spec |
| Gateway | `kong*.yaml`, `deck` files, Apigee proxies, `apigateway` exports, NGINX/Envoy configs | Public routes → upstream services, plugins (auth, rate limits), environments |
| Database | `migrations/`, `db/migration/` (Flyway `V*__*.sql`), Liquibase changelogs, `alembic/versions/`, `prisma/schema.prisma`, ORM models, `*.sql` DDL | Tables/collections, columns, keys, relations, indexes, the order of migrations, which service owns which tables |
| Messaging | Kafka/RabbitMQ/SQS/PubSub topic names in config or code | Topics/queues, producers, consumers, message shapes |
| Infrastructure | `*.tf`, `helm/`, `charts/`, `k8s/`, `kustomize/`, Ansible `inventories/` and `roles/`, `serverless.yml`, CloudFormation, Pulumi | Hosts/VMs/clusters, services and replicas, networking, managed services, environments |
| Deployment and config management | Chef (`cookbooks/`, `recipes/`, `roles/`, `environments/`, `Policyfile.rb`, `metadata.rb`), Habitat (`habitat/plan.sh`, `plan.ps1`, `default.toml`, `hooks/`), Puppet (`manifests/`, `hiera`), Ansible playbooks, Helm values per environment, Argo CD/Flux apps, deploy jobs in CI | **The deployment inventory:** which component is deployed to which hosts, clusters or namespaces, per environment and site; how it is started and supervised; config values per environment (names, never secret values) |
| Access and security | Access-policy repos, OAuth/OIDC client config, API keys/scopes per client, mTLS or certificate config (metadata only), security library setup | Who may call what (clients, scopes, roles), per API and per environment; how callers authenticate. Never key or certificate material. |
| Batch and scheduling | Job classes/scripts, schedulers (cron, Quartz, workload-scheduler job definitions), wiki schedule pages | Each job: what it does, its trigger or schedule, inputs and outputs, what it depends on, what happens when it fails |
| Observability | Prometheus/Alertmanager rules, Grafana dashboard JSON, Splunk saved searches, Datadog monitors, logging config, `SLO*` files | Alerts (condition, severity, what it means), dashboards (panels), log sources and indexes, SLOs |
| Docs | `docs/`, `adr/`, `doc/adr/`, `RUNBOOK*`, `CONTRIBUTING*`, `CHANGELOG*`, wiki pages | Decisions, runbooks, setup steps, conventions, release history |
| Tests | `test/`, `tests/`, `__tests__/`, `*_test.*`, `*.spec.*`, `e2e/` | Test types, how to run them, coverage of key flows |
| Ownership | `CODEOWNERS`, `OWNERS`, `MAINTAINERS` | Who owns what |

**Cross-source links matter most.** Note every place one source refers to another, because these become the architecture and flow sections:
- a URL or service name in config;
- a package dependency on another source's package;
- a gateway route to a service;
- an access policy for an API;
- a deployment recipe or plan for a component;
- a migration folder owned by a service;
- an alert on a service's metric.

## Inferring roles and relations

T0 never says what a source is. Work it out, record it with evidence, and let `notes` correct it.

For every source, and for every component inside a source that holds several, decide:

| Inference | Values | Typical evidence |
|---|---|---|
| **role** | `api`, `batch`, `service` (long-running, not an API), `frontend`, `library`, `gateway-config`, `access-policy`, `database`, `deployment`, `infrastructure`, `docs`, `other` | An OpenAPI spec or HTTP routes → api. A `main` that runs once and exits, a scheduler entry or job definitions → batch. Published as a package and depended on by others → library. Only gateway or policy files → gateway-config / access-policy. Deployed with the product but not part of it (a load generator, a test harness) → other. |
| **exposure** | `external`, `internal`, `none` | A public gateway route, a partner-facing spec, an external host name → external. Called only by other components → internal. Libraries and batch jobs → none. |
| **related** | Ids of the sources it configures, deploys, depends on or is configured by | Gateway route upstream = the API's service name; a repo named `<api>-gw` (or a convention saying so); a cookbook or plan installing the component's artifact; a dependency on a library's package. |
| **deployed to** | Per environment and site: hosts, clusters or namespaces | Chef environments and roles, Habitat service groups, Helm values, Ansible inventories, Terraform outputs, CI deploy jobs; cross-checked against docs. When the T0 has no `environments`, name the environments these show (e.g. "PR preview: cluster prs, namespace pr<N>") and mark them inferred. |

Write each inference with its evidence (`path#Lline`, or a short reason) in the notes. When the evidence is thin or conflicting, say so: it goes to `open-questions.md`, not into the KB as fact.

Config repos (gateway, access policy, database, deployment) get **no component page of their own**. Their facts go on the pages of the components they belong to, and they are listed under those components as related sources. If a config repo can't be tied to any component, list it in `open-questions.md`.

## Notes file format (`.bigbang/notes/<id>.md`)

```markdown
# <id> (<section>[, from collection <collection id>])
revision: <sha or hash>   read: <n> files   depth: <depth>

## What it is
One paragraph.

## Components and entry points
One line per component; a table when the source holds several (component | folder | language | port | entry point | calls).
- ...  [<id>:path#Lnn]

## Artifacts found
- CI: .github/workflows/ci.yml (build, test, publish image sample/catalog-api)
- ...

## Key facts
- ...  [<id>:path#Lnn]

## Links to other sources
- calls orders-service at ORDERS_URL  [<id>:src/config.ts#L8]

## Inferred
- role: api   evidence: openapi.yaml, Spring @RestController routes  [<id>:src/main/java/.../OrderController.java#L12]
- exposure: external   evidence: routed by orders-api-gw on the public gateway  [orders-api-gw:routes.yaml#L4]
- related: orders-api-gw (gateway config), access-orders-api (access policy), orders-cookbook (deployment)
- deployed to: prod dc-north app-ord-01..02, prod dc-south app-ord-03..04  [orders-cookbook:environments/prod.json#L10]
(For a source with several components: one block of these lines per component.)

## Unclear
- docs vs code, gaps, risks noticed  [<id>:path#Lnn]
```

## Depth

| Depth | Read |
|---|---|
| `quick` | READMEs, build manifests, CI files, Dockerfiles, API specs, the top-level folder structure, and T0 notes. Skip source code except entry points. |
| `standard` | Everything in `quick`, plus: main modules and routes, config, migrations/models, IaC, gateway configs, observability configs, and docs/ADRs. |
| `deep` | Everything in `standard`, plus: all source files of the main components, tests, and full history of migrations/ADRs. Produces per-module pages (see `knowledgebase.md`). |
