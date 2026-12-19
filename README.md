# bigbang

**Turn your AI tool into an expert on your systems.**

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**See it in one minute:**

https://github.com/user-attachments/assets/13651d1e-07ba-4a8f-a208-9dc01799d5a1

> **Status: early stage.** `/bigbang` has been tested end to end in Claude Code on a public 12-service project, and in GitHub Copilot on a real project; OpenAI Codex and Cursor are untested so far. [Universe](universe/README.md), the app that turns each knowledge base into a project agent, had its first release (0.1.0, early). Try it, break it and tell us what happened. See the [roadmap](#roadmap).

**See a real one:** [bigbang-kb/demo-online-boutique](https://github.com/bigbang-kb/demo-online-boutique) holds the knowledge base and assistant that bigbang generated from Google's Online Boutique, with the knowledge base pages exactly as bigbang wrote them. Read it on GitHub, or clone it and ask `/online-boutique` questions.

**Contents:** [What is bigbang?](#what-is-bigbang) · [Quick start](#quick-start) · [What it looks like](#what-it-looks-like) · [What you get](#what-you-get) · [The T0.yaml](#the-t0yaml) · [Using it across a company](#using-bigbang-across-a-company-build-your-universe) · [Safety and privacy](#safety-and-privacy) · [Troubleshooting](#troubleshooting) · [Roadmap](#roadmap) · [Contributing](#contributing)

---

## What is bigbang?

**Today, engineering knowledge is scattered.**

- Code is in Git repositories.
- API definitions are elsewhere.
- Infrastructure and deployment configs are somewhere else.
- Architecture decisions are in documents and wikis.
- Operational knowledge is spread across teams.

**Your AI tool sees almost none of it.** It sees the repository you have open and guesses the rest.

**People have the same problem.** New team members spend weeks piecing it together. Product owners wait for the one person who knows. Support has to find out what an alert means and who owns it.

**bigbang brings it together, one project at a time.** You list your sources once in a small `T0.yaml` file and run `/bigbang`. It reads them and creates:

- **A knowledge base for your AI to work from.** It covers the architecture, components, APIs, data, deployment and operations, and every fact cites its source. People can read it too, as markdown or as a website.
- **An assistant that knows your project,** e.g. `/my-project`. An engineer can ask *"how does an order reach the database?"* and a product owner can ask *"what happens if a book sells out during checkout?"* Both get an answer they can follow, with sources.

When the project changes, run `/gravity` to bring the knowledge base up to date.

**What makes it different:**

- **Made for any AI tool.** bigbang is a set of agent skills: plain markdown instructions in the open `SKILL.md` format, which Claude Code, GitHub Copilot, OpenAI Codex, Cursor and other tools support. It has been tested in Claude Code and GitHub Copilot so far.
- **No new connectors and no server.** bigbang uses the access your AI tool already has: your files, `git`, your shell, and any MCP servers you've connected. (MCP servers are connectors your AI tool can use to reach other systems, e.g. Confluence, Jira, Grafana or a database.)
- **Live answers too.** If you've connected your log, monitoring or ticket systems, the assistant can look things up there, e.g. *"why are orders failing in production right now?"*
- **Standardized output.** Every project's knowledge base has the same layout, so assistants, people and (later) agents can work with any project the same way.
- **Safe by default.** bigbang is read-only towards sources, reads database schemas only, redacts secrets, and asks before running commands.

## The names

bigbang borrows its vocabulary from cosmology. It's a little playful, and it maps to how the pieces fit together.

| Name | What it is |
|---|---|
| **`T0.yaml`** | The project's configuration. Time doesn't exist before the big bang; T0 is where it starts. |
| **`/bigbang`** | Creates the project's knowledge base and skill from its T0. |
| **`/gravity`** | Keeps the knowledge base up to date as code, configs and tools change. It makes things that are floating around fall into place. |
| **universe** | A self-hosted web app where anyone in the company chats with an agent for each project, built on its knowledge base. *(early)* |

## How it works

```mermaid
flowchart LR
    sources["Git repos · CI/CD · Registries<br/>API specs and gateways · DB schemas<br/>Docs and wikis · Infrastructure · Monitoring"]
    t0["T0.yaml"] --> bang["/bigbang"]
    sources --> bang
    bang --> kb["knowledgebase/"]
    bang --> skill["skills/#lt;project#gt;/"]
    skill --> tools["Claude Code · Copilot · Codex · Cursor"]
    gravity["/gravity"] -. keeps current .-> kb
    kb -. published to .-> universe["universe: one agent per project"]
```

## Quick start

### What you need

- An AI coding tool that supports `SKILL.md` skills, e.g. Claude Code.
- `git`.
- [Node.js](https://nodejs.org) 18 or later, only for the one-line installer.
- Read access to the project's sources: the repos, and any wiki or other systems you want included.

### 1. Install the skills into a hub folder

bigbang writes each project's T0, knowledge base and assistant into one folder of your own, the **hub**. Create it and install both skills into it (they work as a pair). With [Node.js](https://nodejs.org) 18 or later:

```bash
mkdir my-hub && cd my-hub
npx bigbang-kb init
```

It asks which AI tool you use, or detects it from the folder, and copies the skills into that tool's skills folder. Use `--tool claude|copilot|codex|cursor|gemini` to choose directly. Then open your AI tool in `my-hub/` and run everything there. Later, `npx bigbang-kb update` replaces the skills with the newest version and never touches your projects.

<details>
<summary>Without Node.js: copy the skills by hand</summary>

```bash
git clone https://github.com/bigbang-kb/bigbang.git
mkdir -p my-hub/.claude/skills my-hub/projects
cp -r bigbang/skills/bigbang bigbang/skills/gravity my-hub/.claude/skills/
```

On Windows (PowerShell):

```powershell
git clone https://github.com/bigbang-kb/bigbang.git
New-Item -ItemType Directory -Force my-hub/.claude/skills, my-hub/projects | Out-Null
Copy-Item -Recurse bigbang/skills/bigbang, bigbang/skills/gravity my-hub/.claude/skills/
```

These use Claude Code's skills folder. For other tools, copy the two folders into that tool's folder instead:

| Tool | Project skills folder |
|---|---|
| Claude Code | `.claude/skills/` |
| GitHub Copilot | `.github/skills/` |
| OpenAI Codex | `.agents/skills/` |
| Cursor | `.cursor/skills/` (also reads `.claude/skills/` and `.agents/skills/`) |
| Gemini CLI | `.gemini/skills/` |
| Others | Check your tool's docs for where it loads `SKILL.md` skills from |

</details>

To share the hub with your team, make it a git repository (`git init`) and commit it.

### 2. Try it on a public project

Save this as `my-hub/projects/online-boutique/T0.yaml`. It points at [Online Boutique](https://github.com/GoogleCloudPlatform/microservices-demo), a public demo shop of 12 microservices:

```yaml
# yaml-language-server: $schema=../../.claude/skills/bigbang/t0.schema.json
bigbang: 1
project:
  name: Online Boutique
  description: A demo web shop made of 12 microservices that talk over gRPC, deployed to Kubernetes.
sources:
  project:
    microservices-demo: https://github.com/GoogleCloudPlatform/microservices-demo.git
knowledgebase:
  depth: quick      # a fast first look; standard and deep read more
  html: true        # also build a small website from the knowledge base
```

Then, in your AI tool:

```text
/bigbang online-boutique
```

bigbang shows what it will read, then starts. It clones the repo, reads it, and writes the knowledge base and an assistant next to the T0. The assistant is named after `project.name`, so ask it:

```text
/online-boutique in plain terms, what does this shop do?
/online-boutique what happens when a customer checks out?
```

Open `projects/online-boutique/knowledgebase/index.md` to read the pages, or `knowledgebase/html/index.html` in a browser.

**Time and cost.** A bang reads a lot of files, which takes time and uses your AI tool's tokens. Start with `depth: quick`. `standard` (the default) and `deep` read more and take longer, so use them once you've seen what you get.

### 3. Describe your own project

Let bigbang draft a T0 from wherever your project is best described:

```text
/bigbang init mcp://wiki/spaces/PROJ/pages/Project Overview  # the project's wiki page (or its URL)
/bigbang init https://github.com/my-org/my-app               # one repository
/bigbang init https://git.example.com/projects/PROJ          # a whole project or org on your git host
/bigbang init ../my-project-repos                            # a folder with your cloned repos
```

From a wiki page, it reads that page and up to 20 related pages (`--pages` changes that). It drafts the repos, environments, log and monitoring links and owners from them, and marks every value with the page it came from, so you can check it.

Or write one yourself, and save it as `projects/my-project/T0.yaml`. This is all a T0 needs:

```yaml
bigbang: 1
project: My Project
sources:
  project:
    app: ../my-app
```

Then run `/bigbang my-project` and ask `/my-project how do I run this locally?`.

To go further, see the commented [template](skills/bigbang/T0.yaml), the [sample T0](projects/sample/T0.yaml), or a [large-project example](skills/bigbang/examples/large-project.T0.yaml) with ~100 repos, several environments and live log systems.

### 4. Keep it current

```text
/gravity my-project --check     # how far behind is the knowledge base?
/gravity my-project             # update it
```

gravity finds what changed since the last run, in the sources and in the T0, and rewrites only the affected pages. It adds a plain-language entry to `changelog.md` describing what changed in the project. Notes your team adds to pages inside `<!-- human -->…<!-- /human -->` blocks are always kept.

You don't have to remember to check. The project assistant can compare the knowledge base with its git sources, and tells you when it is behind for what you asked about.

## What it looks like

Every page opens in plain language and then goes into technical detail. Every fact ends with a citation: which source, which file, which lines. This sentence is from the Online Boutique page for its shipping service:

> Any non-empty cart costs **$8.99**, an empty one $0 [microservices-demo:src/shippingservice/quote.go#L34-L39].

`microservices-demo` is the source's name in the T0, then the file in it, then lines 34–39. Anyone can open those lines and check. `/gravity` uses the same citations to know which pages a change affects.

The assistant answers from these pages and cites them too:

> **You:** `/online-boutique` what does shipping cost?
>
> **Assistant:** A flat $8.99 for any order with at least one item, whatever the address or the number of items. The quote comes from the shipping service (`components/shippingservice.md`, citing `src/shippingservice/quote.go#L34-L39`)…

The complete Online Boutique knowledge base and assistant are in the [demo repo](https://github.com/bigbang-kb/demo-online-boutique). [`projects/sample/`](projects/sample/) shows the complete layout for a fictional bookshop. It's a skeleton: the files, frontmatter and sections are real, but there's no content, because its sources are imaginary.

## What you get

Everything is written next to your `T0.yaml`:

```text
projects/my-project/
├── T0.yaml
├── knowledgebase/
│   ├── index.md              start here: a map of every page
│   ├── overview.md           purpose, users, tech stack
│   ├── architecture.md       components, communication, main flows
│   ├── components/<id>.md    one page per component: what it is, related config, where it runs
│   ├── apis/<name>.md        endpoints, gateway routes, consumers
│   ├── data/<name>.md        tables, ER diagram, migrations
│   ├── build-and-deploy.md   pipelines, artifacts, environments
│   ├── infrastructure.md     runtime, networking, what is deployed where
│   ├── security.md           who can call what, and how they authenticate
│   ├── operations.md         logs, dashboards, alerts, batch schedules, runbooks
│   ├── platforms.md          other teams' libraries and platforms it uses
│   ├── development.md        local setup, tests, conventions
│   ├── decisions.md          architecture decisions
│   ├── glossary.md           project terms
│   ├── sources.md            what was read, from where, at which revision
│   ├── open-questions.md     what bigbang couldn't determine
│   ├── changelog.md          what changed in the project, run by run, in plain language
│   ├── manifest.json         machine-readable index
│   └── html/                 optional static site for people
├── skills/my-project/
│   └── SKILL.md              the project assistant (also installed into your tool)
└── .bigbang/                 what /gravity needs for incremental updates:
    ├── state.json            revisions of every source (and every repo of a collection) at the last run
    ├── provenance.json       which source files each page was built from
    ├── T0.last.yaml          the T0 as of the last run
    └── inventory/            file lists for local folders that aren't git repos, and pages read from wikis
```

Commit the whole folder. Only `.bigbang/notes/` is git-ignored. Anyone who checks it out can use the assistant and run `/gravity`.

## The T0.yaml

A T0 says three things: **where to look**, **what no source contains**, and **corrections**. bigbang works out the rest by reading:
- which repos are APIs, batch jobs, libraries or front ends;
- what is reachable from outside;
- which gateway, access-policy, database or deployment repo belongs to which component;
- which hosts each component runs on, in each environment.

It records each conclusion with its evidence, so you can check it, and you correct it with `notes` when it's wrong.

| Section | For |
|---|---|
| `sources.project` | This project's own material, documented in full: a repo, a folder, or a **whole project, org or group of repos in one line**. Its configuration kept elsewhere (e.g. access policies in another team's repository) belongs here too. |
| `sources.shared` | Other teams' libraries and platforms it may use: shared frameworks, the API gateway, an access service. bigbang checks which repos actually depend on each one and at which version, reads it at that version, and skips the ones nobody uses. Documented only as far as this project uses them. |
| `sources.docs` | Written documentation: wiki spaces, design documents, ADRs, runbooks. When docs and code disagree, the code wins and the conflict is recorded. |
| `live` | Systems the project assistant may look things up in when someone asks: logs, monitoring, metrics, tickets. Each one has how to reach it (an MCP server or a command) and links per environment. |
| `environments` | The environments and the sites (data centres, regions) each runs in. |
| `conventions` | Facts no source contains, in plain language, e.g. "requests go gateway → load balancer → VMs". |

Entry names are ids you choose. Nothing in the format is tied to a particular company's setup.

**A whole project in one line.** Point `from` at a project or org and every repo in it becomes a source. A new repo is picked up by the next `/gravity` run.

```yaml
sources:
  project:
    shop:
      from: https://git.example.com/projects/SHOP     # or https://github.com/my-org, or a folder of clones
      repos: ["*", "!*-sandbox"]                       # optional filter
      per_repo:
        legacy-api: { notes: "Deprecated; replaced by orders-api." }
```

Each source's `from` says where to read it from:

| `from` | Example |
|---|---|
| Local path | `../my-app` |
| Git repo | `git@github.com:org/api.git` |
| A whole project, org or folder of repos | `https://git.example.com/projects/SHOP`, `../all-clones` |
| URL | `https://developer.example.com/openapi.yaml` |
| Path inside another source | `api:db/migrations` |
| MCP server | `mcp://wiki/spaces/PROJ` |
| Package | `npm:@org/sdk`, `maven:com.org:client`, `oci:ghcr.io/org/app` |
| Command output | `"$ kubectl get deploy -n shop -o yaml"` |

The command form makes T0 open-ended: anything you can export from a command line can be a source.

Secrets never go in T0. Write `${env:NAME}` and keep the value in an environment variable.

**Editor support:** T0 has a [JSON Schema](skills/bigbang/t0.schema.json). Editors with YAML language support (VS Code, JetBrains) give autocomplete, hover help and error highlighting through the first line of the template:

```yaml
# yaml-language-server: $schema=../../skills/bigbang/t0.schema.json
```

## Using bigbang across a company: build your universe

bigbang works on one project at a time, and a company has many. The intended setup is a single **hub repository** that holds every project's knowledge base:

```text
company-hub/
├── .claude/skills/          bigbang and gravity, plus every generated project skill
├── .bigbang-cache/          shared clones and snapshots (never committed)
├── projects/
│   ├── T0.base.yaml         what every project shares (optional)
│   ├── storefront/          T0.yaml, knowledgebase/, skills/storefront/
│   ├── payments/            T0.yaml, knowledgebase/, skills/payments/
│   └── data-platform/       ...
```

Nothing records where the hub is. `/bigbang <name>`, `/gravity <name>` and `/gravity --all` find it by looking up from the folder you're in for the folder that holds `projects/`, like git finds its repository. So they work from the hub root, from `projects/`, or from inside a project folder. A path to a T0 works from anywhere. Everything a run writes goes next to that T0, and the project skill is installed at the hub root, e.g. `.claude/skills/<name>/`.

1. **Bang each project.** Each team writes a T0 for its project (`/bigbang init` gets them most of the way) and runs `/bigbang <name>` in the hub.
   - Shared libraries can get their own bigbang project in the hub, and the projects that use them link to it.
2. **Commit to the hub.** Commit the knowledge bases and skills. Anyone who clones the hub gets an assistant for every project in their AI tool.
3. **Keep it current.**
   - Run `/gravity <project>` after changes, or `/gravity --all` for the whole hub. `/gravity --all --check` shows which projects are behind.
   - To automate it, `/gravity schedule` prints a ready-made scheduled CI job for the hub that opens a pull request with the updates.
4. **Run a universe** (optional, see below). Every bang and gravity run is then published to it, and anyone in the organization (engineering, product, business, support) can chat with each project's agent in the browser, without an AI coding tool.

### Universe: an agent for every project

[Universe](universe/README.md) is a self-hosted web app. Pick a project's agent from a list and ask it anything about the project; it answers from the knowledge base, can check details in the source code, and cites what it read. It's early: try it, and tell us what breaks.

You never create an agent by hand. bigbang publishes each knowledge base when a run ends, and universe creates or updates the project's agent. Start universe from its ready-made image:

```bash
echo "ANTHROPIC_API_KEY=..." > .env      # or another provider's key: see universe/README.md
docker run -d --name universe --restart unless-stopped \
  -p 127.0.0.1:4100:4100 --env-file .env -v universe-data:/data \
  ghcr.io/bigbang-kb/universe:latest     # http://127.0.0.1:4100
```

(On Windows PowerShell, and to build it yourself with docker compose, see the [universe README](universe/README.md#run-it-with-docker).)

Then run `/bigbang <project>` in a hub on the same machine: the agent shows up in universe. To publish projects banged earlier, run `npx bigbang-kb announce --all` in the hub.

**For a team**, run universe on a server in shared mode, behind your sign-in proxy, and let the hub's CI publish each merged change: `/gravity schedule` prints the workflow. The hub never needs to be mounted or reachable from universe. The [universe README](universe/README.md) covers the settings, deployment modes, private repositories, and where data goes.

A hosted universe and a knowledge base registry are planned later, as the way bigbang sustains itself.

**Where clones go.** Repositories and wiki pages that bigbang fetches go into a cache that is never committed:
- In a hub, that is one shared `.bigbang-cache/` at the hub root, so a repo used by several projects is cloned once.
- Outside a hub, it is `.bigbang/cache/` in the project.
- Set `BIGBANG_CACHE` to put it anywhere else, e.g. a larger disk.

Clones are shallow (latest commit only). Deleting the cache is always safe; the next run fetches what it needs.

**Big wikis.** bigbang lists a wiki space's page titles first, then reads only the pages relevant to the project: about 20 at `quick` depth and 100 at `standard`. It skips meeting notes, retros and long-abandoned pages, and records what it read and skipped. `include`/`exclude` on page paths let you steer it.

### Sharing settings across projects: the base T0 (optional)

Projects in one company usually share a lot:
- the same environments and data centres;
- the same log, monitoring and ticket systems, with the same links per environment;
- the same company-wide libraries and API gateway;
- the same conventions.

Repeating all of that in every project's T0 means 20 copies to keep in step. When a log URL changes, some get missed, and the assistants drift apart.

A **base T0** (`projects/T0.base.yaml`, next to the project folders) holds those shared things once. Each project's T0 includes it with `extends` and keeps only what is specific to that project:

```yaml
# projects/T0.base.yaml: what every project shares
bigbang: 1
base: true
environments: { test: Test, prod: { name: Production, sites: [dc1, dc2] } }
live:
  logs: { via: mcp://logs, urls: { test: https://logs-test.example.com, prod: https://logs.example.com } }
```

```yaml
# projects/payments/T0.yaml: only what is specific to this project
bigbang: 1
extends: ../T0.base.yaml
project: Payments
sources:
  project:
    payments: https://git.example.com/projects/PAY
```

- **Merging.** bigbang merges the base into the project's T0 before it starts. Where both set the same key, the project's T0 wins, so one project can override or add to anything shared.
- **Updates.** A change to the base reaches every project on its next `/gravity` run.
- **Limits.** A base never holds a project or project sources, and you can't bang it on its own.
- **New projects.** `/bigbang init` adds the `extends` line automatically when `projects/T0.base.yaml` exists.
- **Explicit only.** bigbang uses a base only when a project's T0 names it in `extends`, so nothing is merged in silently.
- **When to skip it.** A hub works fine without a base. You don't need one for a single project or for projects that share nothing.

Full example: [`T0.base.yaml`](skills/bigbang/examples/hub.T0.base.yaml).

## Safety and privacy

A knowledge base is shared widely, so bigbang is careful about what goes into it:

- **Read-only.** It never writes, commits or pushes to the systems it reads.
- **Schema only.** It never reads row data from databases.
- **Redaction.** It redacts secrets (keys, tokens, passwords, connection strings) and skips `.env` files, private keys and credential files.
- **Confirmation.** If your T0 lists commands to run (`$ command` sources), it shows them and asks first; `safety.commands` changes that. It reads the repos and pages in the T0 without asking.
- **Live lookups are read-only.** The project assistant only reads logs, monitoring and tickets, keeps queries narrow, masks personal data, and never stores the results. `safety.live` can make it ask first, or turn lookups off.
- **Honesty.** It doesn't invent. Every fact is cited, and gaps go into `open-questions.md`.
- **Your AI tool's model sees what bigbang reads.** bigbang runs inside your AI tool, so the code and documents it reads are sent to the model that tool uses. Use a tool and model your organization allows for that material.

Details are in [`references/safety.md`](skills/bigbang/references/safety.md).

## Troubleshooting

- **The project assistant doesn't show up.** Some tools only load skills at startup. Restart your tool or start a new session, then try `/<project>` again.
- **The knowledge base says something wrong.** Add a correction to the T0, e.g. under `notes` for that source, and run `/gravity <project>`. Corrections in the T0 always win over what bigbang inferred. Or add a note to the page inside `<!-- human -->…<!-- /human -->`, which every update keeps.
- **A run was interrupted.** Run the same command again. bigbang and gravity record their progress and carry on where they stopped.
- **A run takes too long.** Set `knowledgebase.depth: quick`, or narrow what is read with `include`/`exclude` on a source.

## Roadmap

**Phase 1: bigbang and gravity**
- [x] T0 format, JSON Schema and template
- [x] T0 for large projects: whole-project collections, shared and docs sources, environments, conventions, live systems, base files
- [x] `/bigbang` skill (instructions, references, templates), drafted
- [x] Sample project skeleton showing the output layout
- [x] `/gravity` skill (change detection, page impact, changelog, freshness check, scheduling), drafted
- [x] First real end-to-end bang on a public project ([Online Boutique](https://github.com/GoogleCloudPlatform/microservices-demo), 12 services), in Claude Code
- [ ] First gravity update on a real upstream change
- [x] Tested in GitHub Copilot, on a real project
- [ ] Tested in OpenAI Codex and Cursor
- [x] `npx bigbang-kb` installer that installs `/bigbang` and `/gravity` together
- [ ] Claude Code plugin marketplace listing

**Phase 2: the universe**
- [x] Self-hostable universe app: choose a project agent and chat with it, with answers that cite the knowledge base and the source code (universe 0.1.0, early; [ready-made Docker image](universe/README.md#the-ready-made-image))
- [x] Every bang is published to universe, which creates and manages the project's agent (bigbang 0.2.0), and a hub's CI can publish each merged change
- [ ] Tested with more model providers than Anthropic's
- [ ] Webhooks that trigger `/gravity` automatically

**Later**
- [ ] Hosted universe
- [ ] Knowledge base registry

## Repository layout

```text
skills/bigbang/
├── SKILL.md                  the /bigbang skill: entry point and steps
├── T0.yaml                   T0 template
├── t0.schema.json            T0 JSON Schema
├── examples/                 large-project T0 and hub base file
├── references/               details loaded step by step (sources, KB layout, safety, install…)
└── templates/                project skill template, HTML site
skills/gravity/
├── SKILL.md                  the /gravity skill: usage and steps
└── references/               change detection, page impact, scheduling
projects/sample/              example T0 and the output layout (skeleton)
bin/cli.js, package.json      the npx bigbang-kb installer (copies the skills; no dependencies)
scripts/                      checks run by CI: T0 files, the sample knowledge base, links, the installer
universe/                     the universe web app (TypeScript; its own README, tests and Docker image)
```

## Contributing

Contributions are very welcome. The project is young, so trying it on a real project and [reporting back](https://github.com/bigbang-kb/bigbang/issues/new?template=bang-report.yml) is one of the most useful things you can do.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the principles, good first contributions and how to change the T0 format. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). To report a security problem, such as a secret copied into a knowledge base, see [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE)
