# Reading sources

## Resolving `from`

A source is either `<id>: <from>` or `<id>: { from: ..., ref, include, exclude, type, env, notes }`. Work out the form of `from` by checking these rules **in order**:

| # | `from` looks like | Form | How to read it |
|---|---|---|---|
| 1 | Starts with `$ ` | command | Run it in a shell from `<root>`, subject to `safety.commands`. Save stdout to `.bigbang/cache/<id>/output.txt`; for clearly structured output, use `output.json` or `output.yaml` instead. A non-zero exit means the source failed; keep stderr for the failure reason. |
| 2 | Starts with `mcp://` | MCP | `mcp://<server>/<resource-path>`. Use the matching MCP server your tool has connected (match `<server>` loosely against server names). Read the resource(s) and save each as markdown or JSON under `.bigbang/cache/<id>/`. No such server means the source failed with the reason "MCP server `<server>` not connected". |
| 3 | `git@…`, `ssh://…`, ends in `.git`, or `https://` on a known git host (`github.com`, `gitlab.com`, `bitbucket.org`, or a host path containing `/scm/` or `/git/`) | git | `git clone --depth 1 [--branch <ref>] <from> .bigbang/cache/<id>`. If `ref` is a commit SHA, clone without `--depth`, then `git checkout <sha>`. Revision: `git rev-parse HEAD`. Use the user's existing git credentials; never ask for or store them. |
| 4 | Starts with `http://` or `https://` (other) | URL | Fetch it and save it under `.bigbang/cache/<id>/`, keeping the file name or using `page.html`/`page.md`. Revision: ETag or Last-Modified if present, else a hash of the content. |
| 5 | `npm:`, `maven:`, `pypi:`, `nuget:`, `helm:`, `oci:`, `go:`, `cargo:`, `gem:` prefix | package | Look up the package's metadata: latest versions, release dates, description, repository link, README if available. Use the registry's public API or CLI, or an MCP server. For `oci:`, list recent tags and read the image config/labels if accessible. Save a summary to `.bigbang/cache/<id>/package.md`. A private registry the user's tools can't reach means the source failed. |
| 6 | `<id>:<path>`, where the part before the first `:` is a source id in this T0 | inner path | Read `<path>` inside the referenced source, after it has been acquired. Acquire referenced sources first. Revision: the referenced source's revision. |
| 7 | Anything else | local path | Relative to `<root>`; absolute paths are allowed. A folder or a file. Read in place; don't copy into the cache. **Inside a git work tree** (kind `local-git`): the revision is `git rev-parse HEAD`, plus a `-dirty` suffix if `git status --porcelain` is non-empty. **Otherwise** (kind `local`): the revision is a content hash (see below), and you also write `.bigbang/inventory/<id>.json` (format in `knowledgebase.md`). |

Rule 6 is checked before rule 7 but after the URL rules, so `C:/path` (drive letter) is not mistaken for an inner path: `C` is not a source id.

### Options

- **`include` / `exclude`** are globs relative to the source root.
  - Apply `include` first: if present, only matching paths are read.
  - Then apply `exclude`, `safety.exclude` and the built-in excludes in `safety.md`.
- **`type`** is a hint that overrides auto-detection, e.g. `kong`, `flyway`, `jenkins`, `splunk`.
- **`env`** tags every fact from this source with that environment in the KB.
- **`notes`** is the T0 author's guidance. Treat it as true, and cite it as `[T0:sources.<group>.<id>.notes]`.

### Content hash (non-git sources)

Use SHA-256 over the sorted list of `relative/path:<sha256 of file>` lines for every file that was read. Use `sha256sum`, `shasum -a 256`, `certutil -hashfile` or `Get-FileHash`, whichever exists. If no hashing tool exists, use the newest modification time plus the file count, and note that in `state.json`.

Also record per-file hashes for the files you cite, because gravity needs them (see `provenance.json` in `knowledgebase.md`).

## Survey checklist

For each source, find and note what exists. Don't read everything: read enough to describe it accurately at the configured depth. The table says where to look and what to capture.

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
| Observability | Prometheus/Alertmanager rules, Grafana dashboard JSON, Splunk saved searches, Datadog monitors, logging config, `SLO*` files | Alerts (condition, severity, what it means), dashboards (panels), log sources and indexes, SLOs |
| Docs | `docs/`, `adr/`, `doc/adr/`, `RUNBOOK*`, `CONTRIBUTING*`, `CHANGELOG*`, wiki pages | Decisions, runbooks, setup steps, conventions, release history |
| Tests | `test/`, `tests/`, `__tests__/`, `*_test.*`, `*.spec.*`, `e2e/` | Test types, how to run them, coverage of key flows |
| Ownership | `CODEOWNERS`, `OWNERS`, `MAINTAINERS` | Who owns what |

**Cross-source links matter most.** Note every place one source refers to another, because these become the architecture and flow sections:
- a URL or service name in config;
- a package dependency on another source's package;
- a gateway route to a service;
- a migration folder owned by a service;
- an alert on a service's metric.

## Notes file format (`.bigbang/notes/<id>.md`)

```markdown
# <id> (<group>)
revision: <sha or hash>   read: <n> files   depth: <depth>

## What it is
One paragraph.

## Components and entry points
- ...  [<id>:path#Lnn]

## Artifacts found
- CI: .github/workflows/ci.yml (build, test, publish image sample/catalog-api)
- ...

## Key facts
- ...  [<id>:path#Lnn]

## Links to other sources
- calls orders-service at ORDERS_URL  [<id>:src/config.ts#L8]

## Unclear
- ...
```

## Depth

| Depth | Read |
|---|---|
| `quick` | READMEs, build manifests, CI files, Dockerfiles, API specs, the top-level folder structure, and T0 notes. Skip source code except entry points. |
| `standard` | Everything in `quick`, plus: main modules and routes, config, migrations/models, IaC, gateway configs, observability configs, and docs/ADRs. |
| `deep` | Everything in `standard`, plus: all source files of the main components, tests, and full history of migrations/ADRs. Produces per-module pages (see `knowledgebase.md`). |
