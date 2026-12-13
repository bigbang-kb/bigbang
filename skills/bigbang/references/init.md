# /bigbang init

Drafts a T0.yaml by scanning local folders, or from a list of repos on a git host, so trying bigbang takes two commands: `/bigbang init` and then `/bigbang <name>`.

## Input

```
/bigbang init [folder | project-url] [--name <Project Name>]
```

- `folder` defaults to the current folder.
- `project-url` is a project, org or group on a git host, e.g. `https://git.example.com/projects/KEY` or `https://github.com/<org>`. See "From a project URL" below.
- `--name` defaults to the name inferred in step 3.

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
   - Otherwise, for a project URL (there is no local folder): `<current folder>/projects/<slug>/T0.yaml`. This makes the current folder a hub; say so in the summary.

   If the file exists, ask before overwriting.
6. **Write the T0.**
   - Start from `<skill>/T0.yaml` (the template), keeping its header comments and the commented-out optional sections so the user can see what else is possible.
   - Fill `project`, `glossary` and `sources` (`project` and `docs` sections), with source paths **relative to the T0 file**.
   - Put each source's "found" line as a comment above it.
   - Set `knowledgebase.depth: quick`, uncommented, so the first run is fast.
   - If the T0 goes into a hub that has `projects/T0.base.yaml`, add `extends: ../T0.base.yaml`, uncommented, with a comment saying which shared settings it brings in (environments, live systems…). Leave out from the new T0 anything the base already provides.
7. **Check it** against `t0.schema.json`, the same as step 1 of the bang.
8. **Show it.** Show the T0 to the user with a short summary: N sources found, where the T0 was written. Ask:

   > Bang now, or edit the T0 first?

   If they say bang, run the bang on it.

## From a project URL

When the input is a project, org or group URL:

1. List its repos as in "Collections" in `sources.md` (MCP, then CLI, then API with a `${env:...}` token, else ask the user). Listing is the only remote call init makes.
2. Write one collection source under `sources.project`, with the URL as `from`. Add a `repos:` filter only to leave out obvious noise (names ending in `-sandbox`, `-poc`, `-test-data`, archived repos), and list the repos found as a comment, grouped by what their names suggest.
3. **Name:** `--name`, else the project or org name. **Description:** leave a TODO comment, since nothing was read yet.
4. Continue at step 5 above.

## Don't

- Don't clone anything, call MCP servers (other than listing repos for a project URL) or run `$ commands` during init.
- Don't guess sources outside what you scanned, such as wikis, shared libraries or live systems. Leave `shared`, `docs` and `live` as commented examples, so the user adds them.
