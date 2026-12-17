# /bigbang init

Drafts a T0.yaml so trying bigbang takes two commands: `/bigbang init` and then `/bigbang <name>`. It can start from local folders, a single repo URL, the list of repos on a git host, or a project's wiki page.

## Input

```
/bigbang init [folder | repo-url | project-url | wiki-page] [--name <Project Name>] [--pages <n>]
```

- `folder` defaults to the current folder.
- `repo-url` is one git repository, e.g. `https://github.com/<org>/<repo>` or `git@git.example.com:team/app.git`. See "From a repo URL" below.
- `project-url` is a project, org or group on a git host, e.g. `https://git.example.com/projects/KEY` or `https://github.com/<org>`. See "From a project URL" below.
- `wiki-page` is a page that describes the project: `mcp://<server>/<page>` (e.g. `mcp://wiki/spaces/KEY/pages/Overview`), or a page URL your tools can read. See "From a wiki page" below.
- `--name` defaults to the name inferred in step 3 (or from the URL or page).
- `--pages` caps how many wiki pages are read in full (default 20). It applies only to a wiki page.

**Which one is it?**
- `mcp://…` is a wiki page.
- A repo URL: it ends in `.git`, starts with `git@` or `ssh://`, or is `https://<host>/<owner>/<repo>` on GitHub, Bitbucket or Codeberg. On other hosts, a URL for which `git ls-remote <url>` succeeds is a repo.
- A URL is a project URL if it names a project, org or group on a git host. Any other URL is a wiki page; if unsure, ask.
- Anything else is a folder.

## Steps

1. **Find the code sources.**
   - If `folder` is a git work tree (`git rev-parse --show-toplevel` succeeds), it is **one** source.
   - Otherwise, look for git repos up to 2 levels deep. Each one is a source.
   - If there are none, look for code folders up to 2 levels deep, i.e. those with a build manifest (`package.json`, `pom.xml`, `pyproject.toml`, `go.mod`, `*.csproj`, `Cargo.toml` …). Each one is a source.
   - If there is still nothing, treat `folder` itself as one source.
   - Skip anything matching the built-in excludes in `safety.md`.
2. **Survey lightly.** For each source, run the survey checklist in `sources.md` at `quick` depth, but only to *detect*, not to read deeply. Collect a "found" line such as: `# found: TypeScript (Express), 2 GitHub workflows, Dockerfile, openapi.yaml, 3 SQL migrations`.
   - Docs-only folders (ADRs, wiki exports, runbooks) go under `sources.docs`. Everything else, including config-only folders (gateway, IaC, deployment, monitoring config), goes under `sources.project`; bigbang works out what each one is.
   - If the scanned folder holds more than ~10 git repos, write it as **one collection** (`from: <folder>`) instead of one entry per repo, and list the repos found as a comment.
   - A git remote URL (`git remote get-url origin`) is noted as a comment, so the user can switch to it.
3. **Infer the project.**
   - **Name:** `--name`, else the scanned folder's name in Title Case, e.g. `my-shop` becomes `My Shop`.
   - **Description:** 2–4 sentences drawn from the READMEs.
   - **Glossary:** up to 5 terms that READMEs or docs define, if any.
4. **Choose ids.** Use folder names lowercased, with characters other than `a-z0-9_-` replaced by `-`. Make them unique.
5. **Choose where T0 goes.**
   - If a hub is found ("Finding the hub" in `SKILL.md`): `<hub>/projects/<slug>/T0.yaml`.
   - Otherwise, for a scanned folder: `<folder>/T0.yaml`. That suits a single repo that keeps its own knowledge base.
   - Otherwise, for a repo or project URL (there is no local folder): `<current folder>/projects/<slug>/T0.yaml`. This makes the current folder a hub; say so in the summary.

   If the file exists, ask before overwriting.
6. **Write the T0.**
   - Start from `<skill>/T0.yaml` (the template), keeping its header comments and the commented-out optional sections so the user can see what else is possible.
   - Fill `project`, `glossary` and `sources` (`project` and `docs` sections), with source paths **relative to the T0 file**.
   - Put each source's "found" line as a comment above it.
   - Set `knowledgebase.depth: quick`, uncommented, so the first run is fast.
   - If the T0 goes into a hub that has `projects/T0.base.yaml`, add `extends: ../T0.base.yaml`, uncommented, with a comment saying which shared settings it brings in (environments, live systems…). Leave out from the new T0 anything the base already provides.
7. **Check it** against `t0.schema.json`, the same as step 1 of the bang.
8. **Show it.** Show the T0 to the user, then close with a short summary that holds only:
   - where the T0 was written;
   - what was found: the number of sources and, for a wiki page, the pages read;
   - what the user should check or fill in: TODOs, links that didn't resolve, anything you were unsure about;
   - this question:

     > Run bigbang now, or edit the T0 first?

   Leave out how you worked, e.g. that the schema check passed, that you are writing the summary, or how you read the command. If they want to run it, do the bigbang on this T0.

## From a repo URL

When the input is one repository:

1. **Check it** with `git ls-remote <url>`. If that fails, stop and say why (not found, no access).
2. **Name:** `--name`, else the repo name in Title Case, e.g. `microservices-demo` becomes `Microservices Demo`. **Id:** the repo name, as in step 4.
3. **Description:** if your tools can read the repo's README without cloning (the host's web page or raw file URL, or an MCP server for the host), take 2–4 sentences from it. Otherwise leave a TODO comment.
4. **Write one source** under `sources.project`, with the URL as `from` (the short form `<id>: <url>` is fine).
5. Continue at step 5 above.

## From a project URL

When the input is a project, org or group URL:

1. List its repos as in "Collections" in `sources.md` (MCP, then CLI, then API with a `${env:...}` token, else ask the user). Listing is the only remote call init makes.
2. Write one collection source under `sources.project`, with the URL as `from`. Add a `repos:` filter only to leave out obvious noise (names ending in `-sandbox`, `-poc`, `-test-data`, archived repos), and list the repos found as a comment, grouped by what their names suggest.
3. **Name:** `--name`, else the project or org name. **Description:** leave a TODO comment, since nothing was read yet.
4. Continue at step 5 above.

## From a wiki page

Many teams keep an overview page that lists their repos, environments, log and monitoring links, owners and key terms. When the input is such a page:

1. **Read the page** in full, through the MCP server or by fetching the URL.
2. **List the titles** of the page tree under it. Don't read those pages yet.
3. **Read up to `--pages` pages** (default 20) in full:
   - pages the start page links to directly;
   - pages in its tree whose titles suggest T0 material: architecture, components, repositories, environments, infrastructure, deployment, monitoring, logging, alerts, batch or schedules, runbooks, contacts, team, glossary.
4. **Draft the T0** from what the pages say, and only from that:

   | On the pages | In the T0 |
   |---|---|
   | Project name, purpose, team, owners, chat and tracker links | `project` |
   | Links to repos, or to a whole project or org on a git host | `sources.project`; a project or org link becomes a collection, with its repos listed as in "From a project URL" |
   | Links to other teams' libraries or platforms the project uses | `sources.shared` |
   | The start page and its wiki space | `sources.docs`, as `mcp://…` or the page URL. Use the space, with an `include` for the project's part of it when the space is shared with other projects. |
   | Environment names, data centres or regions | `environments` |
   | Log, monitoring, dashboard and ticket links, per environment where stated | `live`, with `urls` per environment. Add `via: mcp://<server>` only when a matching MCP server is connected; otherwise leave `via` as a comment. |
   | Facts about how things fit together that no repo would hold, e.g. how traffic flows, where schedules are kept | `conventions` |
   | Defined terms and acronyms | `glossary` |

5. **Mark where each value came from** with a comment, e.g. `# from wiki: Payments / Environments`, so the user can check it. Wiki pages go stale.
6. **Check repo links cheaply:** list the project's repos, or `git ls-remote` a single repo. Comment out links that don't resolve, with the reason.
7. **Continue at step 5** of the steps above. In the summary, list the pages read, and the number of pages in the tree that were not read.

**Rules for this mode:**
- **Use only what the pages state.** Leave a section commented out rather than guess.
- **Never copy secrets.** Pages sometimes hold passwords, tokens or connection strings. Skip them, and tell the user which page has one, so they can remove it.
- **Personal data:** take only the team, owner and contact names and channels the page gives for the project.

## Don't

- Don't clone anything or run `$ commands` during init. The only remote calls are listing a project's repos, `git ls-remote` on repo links, reading one repo's README as in "From a repo URL", and reading the wiki pages described above.
- Don't guess sources that weren't found, such as wikis, shared libraries or live systems. Leave `shared`, `docs` and `live` as commented examples, so the user adds them.
