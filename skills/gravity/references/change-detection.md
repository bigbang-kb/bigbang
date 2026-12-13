# Change detection

Two comparisons:
- the T0 against `.bigbang/T0.last.yaml`;
- each source's current revision against the revision recorded in `.bigbang/state.json`.

## T0

If the T0's SHA-256 equals `state.t0_hash`, the T0 is unchanged; skip to Sources. Otherwise, parse both files and compare them key by key:

| What changed | Meaning for this run |
|---|---|
| Source added | Read it and survey it fully (bigbang steps 3–4 for that source). Create its pages. |
| Source removed | Delete the pages built only from it. Strip its citations from other pages and re-check the facts they supported. Remove it from `sources.md`, `state.json` and `inventory/`. |
| A source's `from`, `ref`, `include` or `exclude` changed | Treat the source as changed as a whole. Re-read it, and compare its files with what the pages cite. |
| A source's `type`, `env` or `notes` changed | Update the pages that list the source in their frontmatter, where those facts appear. |
| A source moved to another group | Treat it as removed and added. |
| `project.description`, `team`, `owners` or `links` | `index.md` and `overview.md`. The project skill if the description changed. |
| `glossary` | `glossary.md`, plus pages that use the changed terms. |
| `assistant.*` (`name`, `persona`, `install`) | Project skill only. If `name` changed, remove the old installed copy and install the new one. |
| `knowledgebase.html` | Turned on: build the whole site. Turned off: delete `knowledgebase/html/`. |
| `knowledgebase.diagrams` | Every page with a diagram. |
| `knowledgebase.depth` | Recommend a fresh `/bigbang`. A depth change touches almost everything. |
| `safety.*` | `exclude` added: treat matching files as deleted. `exclude` removed: treat matching files as added. `redact_secrets` turned on: re-run redaction over every page. |
| `gravity.*` | Nothing to rebuild. If `schedule` changed, remind the user to update their scheduled job (`references/scheduling.md`). |
| `extends`, `universe` | Reserved; ignore. |

If `T0.last.yaml` is missing (a knowledge base from an older bigbang) and the hash differs, you can't tell what changed. Treat every source as changed as a whole, and say so in the plan.

## Sources

Apply the source's `include`/`exclude`, `safety.exclude` and the built-in excludes (`<bigbang>/references/safety.md`) to every file list below. Changes to excluded files don't count.

With `--only <id>`, check only that source, plus sources that refer to it through `<id>:<path>`.

### `git` (remote repository)

1. **Cheap check:** `git ls-remote <from> <ref>`, or `HEAD` without a ref. The same SHA as the recorded `revision` means unchanged; stop here for this source. This is all `--check` does: report "new commits", without a count.
2. **Get the new revision:**
   - if `.bigbang/cache/<id>/` exists: `git -C .bigbang/cache/<id> fetch --depth 1 origin <ref>`, then check it out;
   - otherwise, clone it as bigbang does.
3. **Get the old revision for the diff:** `git -C .bigbang/cache/<id> fetch --depth 1 origin <old-sha>`. GitHub, GitLab and Bitbucket allow fetching a reachable commit by SHA.
4. **List the changes:** `git -C .bigbang/cache/<id> diff --name-status <old-sha> <new-sha>`, which gives A/M/D/R lines. Treat a rename (R) as a delete plus an add.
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

Read the same resource(s) again and hash the snapshot. A different hash means **changed as a whole**. If the server isn't connected, report "not checked: MCP server `<server>` not connected"; this doesn't count as a change.

### `package`

Look up the metadata again: latest versions, release dates, description. A different hash of that summary means **changed as a whole**. A new version is worth a changelog line on its own.

### `command`

Run it again, following `safety.commands`. In `--check` mode, run it only if `safety.commands` is `allow`; otherwise report "not checked". A different hash of the output means **changed as a whole**.

## The change set

Collect the results in `.bigbang/notes/changes.json`. It is working data, not committed:

```json
{
  "t0": { "changed": true, "sources_added": ["partner-api"], "sources_removed": [], "keys": ["project.description"] },
  "sources": {
    "catalog-api": { "old": "a1b2c3d", "new": "e4f5a6b", "added": ["db/migrations/V4__refunds.sql"], "modified": ["src/routes/books.ts"], "deleted": [], "whole": false },
    "wiki": { "old": "sha256:…", "new": "sha256:…", "whole": true },
    "dashboards": { "status": "not checked", "reason": "MCP server 'grafana' not connected" }
  }
}
```

**A source that fails to read is not a change.** Keep its pages as they are, and record the failure in `sources.md` and the report.
