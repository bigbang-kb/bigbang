# /bigbang init

Drafts a T0.yaml by scanning local folders, so trying bigbang takes two commands: `/bigbang init` and then `/bigbang <name>`.

## Input

```
/bigbang init [folder] [--name <Project Name>]
```

- `folder` defaults to the current folder.
- `--name` defaults to the name inferred in step 3.

## Steps

1. **Find the code sources.**
   - If `folder` is a git work tree (`git rev-parse --show-toplevel` succeeds), it is **one** source.
   - Otherwise, look for git repos up to 2 levels deep. Each one is a source.
   - If there are none, look for code folders up to 2 levels deep, i.e. those with a build manifest (`package.json`, `pom.xml`, `pyproject.toml`, `go.mod`, `*.csproj`, `Cargo.toml` …). Each one is a source.
   - If there is still nothing, treat `folder` itself as one source.
   - Skip anything matching the built-in excludes in `safety.md`.
2. **Survey lightly.** For each source, run the survey checklist in `sources.md` at `quick` depth, but only to *detect*, not to read deeply. Collect a "found" line such as: `# found: TypeScript (Express), 2 GitHub workflows, Dockerfile, openapi.yaml, 3 SQL migrations`.
   - Folders that are clearly not code go in the matching group instead of `repos`: docs-only folders, IaC-only folders, monitoring configs.
   - A git remote URL (`git remote get-url origin`) is noted as a comment, so the user can switch to it.
3. **Infer the project.**
   - **Name:** `--name`, else the scanned folder's name in Title Case, e.g. `my-shop` becomes `My Shop`.
   - **Description:** 2–4 sentences drawn from the READMEs.
   - **Glossary:** up to 5 terms that READMEs or docs define, if any.
4. **Choose ids.** Use folder names lowercased, with characters other than `a-z0-9_-` replaced by `-`. Make them unique.
5. **Choose where T0 goes.**
   - If the current folder has a `projects/` folder, or the user is in the bigbang repo or a hub repo: `<cwd>/projects/<slug>/T0.yaml`.
   - Otherwise: `<folder>/T0.yaml`.

   If the file exists, ask before overwriting.
6. **Write the T0.**
   - Start from `<skill>/T0.yaml` (the template), keeping its header comments and the commented-out optional sections so the user can see what else is possible.
   - Fill `project`, `glossary` and `sources`, with source paths **relative to the T0 file**.
   - Put each source's "found" line as a comment above it.
   - Set `knowledgebase.depth: quick`, uncommented, so the first run is fast.
7. **Check it** against `t0.schema.json`, the same as step 1 of the bang.
8. **Show it.** Show the T0 to the user with a short summary: N sources found, where the T0 was written. Ask:

   > Bang now, or edit the T0 first?

   If they say bang, run the bang on it.

## Don't

- Don't clone anything, call MCP servers or run `$ commands` during init. Init only looks at local files.
- Don't guess sources outside the scanned folder, such as wikis or registries. Leave those groups commented out, so the user adds them.
