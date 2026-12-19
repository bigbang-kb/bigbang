# Change detection

Three comparisons:
- the T0 against `.bigbang/T0.last.yaml`;
- each collection's repo list against `state.collections`;
- each source's current revision against the revision recorded in `.bigbang/state.json`.

## T0

**Resolve it first.** If the T0 uses `extends`, merge its base in exactly as bigbang step 1 does, and compare the **resolved** T0. A change to the base file then shows up here like a change to the T0, for every project that extends it.

**Compare it with `.bigbang/T0.last.yaml` key by key, every run.** Read both files and parse them; don't decide from a hash alone. Computing a hash needs a shell, which some tools don't have, and a guessed "unchanged" silently skips work. Both files are small. In the plan, say what you compared and list every key that differs, old → new (e.g. `knowledgebase.html`: false → true), or "T0 unchanged (compared with T0.last.yaml)".

Each changed key means:

| What changed | Meaning for this run |
|---|---|
| Source added | Read it and survey it fully (bigbang steps 3–4 for that source). Create its pages. |
| Source removed | Delete the pages built only from it. Strip its citations from other pages and re-check the facts they supported. Remove it from `sources.md`, `state.json` and `inventory/`. |
| A source's `from`, `ref`, `include` or `exclude` changed | Treat the source as changed as a whole. Re-read it, and compare its files with what the pages cite. |
| A source's `type`, `env`, `notes` or `depth` changed | Update the pages that list the source in their frontmatter, where those facts appear. New `notes` may correct an inference: update the manifest's `component` record (`corrected_by`) and every page that states the old inference. A `depth` change re-reads the source at the new depth. |
| A source moved to another section (`project`, `shared`, `docs`) | Treat it as removed and added: its pages change kind, e.g. a component page becomes a section of `platforms.md`. |
| A collection's `repos`, `per_repo` or `prefix` changed | Re-expand it (below). `per_repo` changes act like `notes`/`ref`/`depth` changes on the matching repos. A `prefix` change renames ids: treat those repos as removed and added. |
| `environments` | `overview.md`, `infrastructure.md`, the "Where it runs" sections of component pages, and the project skill. |
| `conventions` | Pages citing `[T0:conventions.<n>]` for changed entries, plus pages the new convention bears on (usually `architecture.md`, `infrastructure.md`, `operations.md`). Renumbering after an insert or removal updates the citations. |
| `live` | Project skill (live systems table), `operations.md` (live systems table), and the log and dashboard links on component pages. Live systems are not re-read. |
| `project.description`, `team`, `owners` or `links` | `index.md` and `overview.md`. The project skill if the description changed. |
| `glossary` | `glossary.md`, plus pages that use the changed terms. |
| `assistant.*` (`name`, `persona`, `install`) | Project skill only. If `name` changed, remove the old installed copy and install the new one. |
| `knowledgebase.html` | Turned on: build the whole site. Turned off: delete `knowledgebase/html/`. |
| `knowledgebase.diagrams` | Every page with a diagram. |
| `knowledgebase.depth` | Recommend a fresh `/bigbang`. A depth change touches almost everything. |
| `safety.*` | `exclude` added: treat matching files as deleted. `exclude` removed: treat matching files as added. `redact_secrets` turned on: re-run redaction over every page. `live` changed: project skill only. |
| `gravity.*` | Nothing to rebuild. If `schedule` changed, remind the user to update their scheduled job (`references/scheduling.md`). |
| `extends` path | Compare resolved T0s as usual; record the new path in `state.extends`. |
| `universe` | Reserved; ignore. |

If `T0.last.yaml` is missing (a knowledge base from an older bigbang), compare the resolved T0's SHA-256 with `state.t0_hash` instead. If they differ, or you can't compute the hash, you can't tell what changed: treat every source as changed as a whole, and say so in the plan.

## Collections

For each collection in the T0, list its repos again the way bigbang did (`<bigbang>/references/sources.md`, "Collections"), apply `repos`, skip archived repos, and compare with `state.collections.<id>.repos`:

| Found | Meaning |
|---|---|
| A repo not listed before | **Source added**: acquire and survey it, then create or update the pages it belongs to. A new config repo (gateway, access policy, deployment) updates the component it configures. |
| A listed repo that is gone, archived or now excluded | **Source removed**, as in the T0 table. |
| A renamed repo (the host reports the rename, or a removed and an added repo have the same first commit) | Remove + add under the new id. Say "renamed from <old>" in the changelog. |
| The same repos | Nothing here; check each repo's revision below. |

If the list can't be fetched (no MCP server, no CLI, no token), keep the recorded list, check the recorded repos individually, and say "collection `<id>` not re-listed" in the report. A failed listing never removes repos.

In `--check`, report added and removed repos by name, e.g. "parcel: 2 new repos (label-api, label-api-gw), 1 archived".

## Sources

Apply the source's `include`/`exclude`, `safety.exclude` and the built-in excludes (`<bigbang>/references/safety.md`) to every file list below. Changes to excluded files don't count.

With `--only <id>`, check only that source, plus sources that refer to it through `<id>:<path>`. When `<id>` is a collection, check its listing and all its repos.

### `shared` sources

A shared library matters to this project only at the versions the project uses. So check **usage** first, and the library's own repo only as needed:

1. **Recompute usage** from the project repos' dependency files, as bigbang does ("Shared sources: who uses them, and which version" in `<bigbang>/references/sources.md`). This is cheap when the dependency files didn't change in the git diffs above: keep the recorded `in_use`.
2. **Compare with `state.json`:**
   - **Unused, still unused:** nothing to do. Don't check the library's repo at all.
   - **Unused, now used** (a repo added the dependency): acquire and read it as bigbang does. Its pages are added.
   - **Used, now unused:** remove its section from `platforms.md`, list it under "Available but not used", and drop its mentions on component pages.
   - **A repo's version changed:** update the version table on `platforms.md` and the component page.
   - **The newest version in use changed** (e.g. 2.3.1 → 2.4.0): read the library at the new tag. The change list is `git diff --name-status <old tag> <new tag>` in its clone, so impact works as for any git source.
   - **The newest version in use is unchanged:** new commits on the library's default branch don't concern this project; ignore them. Only a source with an explicit `ref` is checked like a normal git source.
3. **Check for a newer release** (`git ls-remote --tags`, or the registry) and update `latest`. A new release alone doesn't rewrite pages. It is noted on `platforms.md`, and in `--check` output as information, e.g. "security-lib 2.5.0 released; this project uses 2.4.0".

### `git` (remote repository)

1. **Cheap check:** `git ls-remote <from> <ref>`, or `HEAD` without a ref. The same SHA as the recorded `revision` means unchanged; stop here for this source. This is all `--check` does: report "new commits", without a count.
2. **Get the new revision:**
   - find the clone: the source's `cache` folder from `state.json`, under the cache root (`BIGBANG_CACHE`, else `<hub>/.bigbang-cache/`, else `<root>/.bigbang/cache/`; see "Where fetched material goes" in `<bigbang>/references/sources.md`);
   - if it exists: `git -C <clone> fetch --depth 1 origin <ref>`, then check it out. It may be shared with other projects and sit at another commit: that's fine, since everything below works by SHA;
   - otherwise, clone it as bigbang does.
3. **Get the old revision for the diff:** `git -C <clone> fetch --depth 1 origin <old-sha>`. GitHub, GitLab and Bitbucket allow fetching a reachable commit by SHA.
4. **List the changes:** `git -C <clone> diff --name-status <old-sha> <new-sha>`, which gives A/M/D/R lines. Treat a rename (R) as a delete plus an add.
5. **Fallback:** if the old commit can't be fetched (history rewritten, force-pushed, server refuses), treat the source as changed as a whole. Compare every file cited in `provenance.json` by hash, and re-survey the source for new material.

### `local-git` (a local folder inside a git work tree)

1. **Current revision:** `git -C <path> rev-parse HEAD`, plus `-dirty` if `git -C <path> status --porcelain` is non-empty.
2. **If the recorded revision is the same and neither is dirty,** the source is unchanged.
3. **Otherwise, list the changes:**
   - `git -C <path> diff --name-status <old-sha>` compares the working tree, including uncommitted changes, against the old commit;
   - add untracked files from `git -C <path> ls-files --others --exclude-standard` as added.
4. **If the recorded revision ended in `-dirty`,** the uncommitted state at the last run isn't in git. Also compare every file cited in `provenance.json` by hash.
5. **For `--check`:** `git -C <path> rev-list --count <old-sha>..HEAD` gives "N commits behind". Add "+ uncommitted changes" when dirty.

### `local` (a local path not in git)

Walk the files, hash each one, and compare with `.bigbang/inventory/<id>.json`:
- a file not in the inventory is **added**;
- a file with a different hash is **modified**;
- a file in the inventory but gone is **deleted**.

If the inventory is missing, compare the cited files from `provenance.json` and treat the source as changed as a whole.

### `inner` (`<id>:<path>`)

It changed if the parent source's change list includes paths under `<path>`, and its change list is that subset. Check the parent first.

### `url`

Request it again: with `If-None-Match`/`If-Modified-Since` if the recorded revision holds an ETag or date, otherwise fetch it and hash the content. A different result means **changed as a whole**.

### `mcp`

**A wiki space read by page tree** (it has a page list in `.bigbang/inventory/<id>.json`):
1. List the tree again: titles, paths, ids, versions. Apply `include`/`exclude`.
2. Compare with the inventory:
   - **a read page with a new version:** modified. Re-read it.
   - **a read page that is gone:** deleted.
   - **a moved or renamed page (same id, new path):** treat as a rename, i.e. delete plus add.
   - **a new page:** decide relevance as bigbang does ("Large docs sources" in `<bigbang>/references/sources.md`). If relevant and within the depth's cap, read it: it is added. Otherwise record it as skipped.
   - **a skipped page that changed:** ignore it, unless its new title makes it relevant.
3. The result is a normal file list (added, modified, deleted) with page paths as file paths, so impact works as for git sources.

**Any other MCP resource:** read the same resource(s) again and hash the snapshot. A different hash means **changed as a whole**. If the server isn't connected, report "not checked: MCP server `<server>` not connected"; this doesn't count as a change.

### `package`

Look up the metadata again: latest versions, release dates, description. A different hash of that summary means **changed as a whole**. A new version is worth a changelog line on its own.

### `command`

Run it again, following `safety.commands`. In `--check` mode, run it only if `safety.commands` is `allow`; otherwise report "not checked". A different hash of the output means **changed as a whole**.

## The change set

Collect the results in `.bigbang/notes/changes.json`. It is working data, not committed:

```json
{
  "t0": { "changed": true, "sources_added": ["partner-api"], "sources_removed": [], "keys": ["project.description"] },
  "collections": { "shop": { "added": ["label-api"], "removed": ["old-poc"], "renamed": {}, "listed": true } },
  "sources": {
    "catalog-api": { "old": "a1b2c3d", "new": "e4f5a6b", "added": ["db/migrations/V4__refunds.sql"], "modified": ["src/routes/books.ts"], "deleted": [], "whole": false },
    "wiki": { "old": "sha256:…", "new": "sha256:…", "whole": true },
    "dashboards": { "status": "not checked", "reason": "MCP server 'grafana' not connected" }
  }
}
```

**A source that fails to read is not a change.** Keep its pages as they are, and record the failure in `sources.md` and the report.
