---
name: gravity
description: Keeps a bigbang knowledge base and project skill up to date. Detects what changed in a project's sources and T0.yaml since the last run, rewrites only the affected pages, and records the changes in plain language in the changelog. Use when the user runs /gravity, asks to update or refresh a project's knowledge base, or asks whether a knowledge base is out of date.
---

# gravity

`/bigbang` builds a project's knowledge base once. `/gravity` keeps it true as the project changes. It finds what changed since the last completed run, works out which pages that affects, and rewrites only those pages. Then it records what changed in `changelog.md`, in plain language anyone can read.

gravity ships with bigbang and depends on it. `<bigbang>` below means the `bigbang` skill folder next to this one (`../bigbang/` from this file). If it isn't there, stop and tell the user to install bigbang alongside gravity.

This skill is instructions only. Use whatever your tool offers to read files, list folders, run shell commands, fetch URLs and call MCP servers.

| File | Read it when |
|---|---|
| `references/change-detection.md` | Steps 2 and 3, and `--check` |
| `references/impact.md` | Step 4 |
| `references/scheduling.md` | The user asks to automate gravity, or the T0 has `schedule` |
| `<bigbang>/references/knowledgebase.md` | Writing or updating any page, the manifest, state or provenance |
| `<bigbang>/references/sources.md` | Reading a changed source; surveying new files |
| `<bigbang>/references/safety.md` | Before reading anything; before writing anything |
| `<bigbang>/references/project-skill.md`, `<bigbang>/references/install.md` | Step 9, refreshing the project skill |
| `<bigbang>/references/html.md` | Step 10, if `knowledgebase.html` is true |

## What the user typed

| Input | Action |
|---|---|
| A path to a T0.yaml, or a name such as `sample` (meaning `projects/<name>/T0.yaml` in the hub) | Update that project. |
| Nothing | Use `./T0.yaml` if it exists. Otherwise find the hub, list its `projects/*/T0.yaml` that have a knowledge base, and ask which one. |
| `--all` | Find the hub, then every `projects/*/T0.yaml` in it with a completed knowledge base, one after another. Show one combined plan, and ask at most once (step 6). |
| `--check` | Only report how far behind the knowledge base is. Change nothing (step 3 only). |
| `--dry-run` | Run steps 1–5 and show the plan, then stop. Change nothing. |
| `--only <id>` | Look for changes in that source only: a source id, a repo id from a collection, or a collection id (its listing and all its repos). Changes to the T0 itself are still applied. |
| `schedule` | Print the job that runs gravity on the T0's `gravity.schedule`. Follow `references/scheduling.md`. |

Flags combine: `/gravity --all --check` gives a freshness table for the whole hub.

Names and `--all` find the hub the same way bigbang does ("Finding the hub" in `<bigbang>/SKILL.md`): by walking up from the current folder to the folder that holds `projects/`. So they work from the hub root, from `projects/` or from inside a project folder. A path works from anywhere. `projects/T0.base.yaml` is a base, not a project: never treat it as one.

## The run

`<root>` is the folder that contains the T0.yaml.

### Step 1: Load

1. **Check the state.** Read `<root>/.bigbang/state.json`:
   - **Missing:** there is no knowledge base yet. Suggest `/bigbang` and stop.
   - **`status: in-progress`:** a bang was interrupted. Suggest `/bigbang` to resume it, and stop.
   - **`status: updating`:** a previous gravity run was interrupted. That's fine: carry on. The last completed state is still in place (see "Write the revisions last" in `knowledgebase.md`). Remember the `gravity.pages_written` list from the state: step 5 needs it.
2. **Check the T0** exactly as `<bigbang>/SKILL.md` step 1 does: schema, resolving `extends`, unique ids, environments, references, env vars, local paths. On an error, stop.

### Step 2: What changed in the T0

Follow `references/change-detection.md` § T0. Compare the resolved T0 with `.bigbang/T0.last.yaml`.

### Step 3: What changed in the sources

Follow `references/change-detection.md` § Collections, then § Sources. Re-listing collections finds repos that were added, archived, removed or renamed. Check `shared` sources last (§ `shared` sources): their usage depends on the project repos' dependency files. For each source you get either:
- **unchanged**;
- **lists of files** added, modified and deleted; or
- **changed as a whole**: URL, MCP, package and command sources, which can't list files. Wiki spaces read by page tree are the exception: they give page lists like files.

**With `--check`:** stop here. Show a table of source | last revision | now | status (up to date / N commits behind / changed / not checked, with the reason). Lead with one plain sentence, e.g. "The Sample knowledge base is behind in 2 of 19 sources; run `/gravity sample` to update it."

**If nothing changed** in the T0 or any source, say "Everything is up to date (last updated <date>)" and stop. Write nothing.

### Step 4: Work out the affected pages

Follow `references/impact.md`. The result is:
- pages to **update**, each with the reason (which change touched it);
- pages to **add**;
- pages to **delete**;
- whether the **project skill** needs refreshing;
- whether the **HTML** needs rebuilding.

### Step 5: Check for hand edits

For every page you're about to update or delete:

1. **Compare hashes.** Compare its current SHA-256, computed after turning CRLF line endings into LF, with its `hash` in `manifest.json`. **If you can't compute a hash** (no shell in your tool), never assume the page is unchanged. If the hub is a git repo, compare the page with its last committed version instead; otherwise treat it as possibly edited (step 4). Either way, say so in the plan.
2. **If they match,** the page is as generated. Carry on.
3. **If they differ** and the page is in `gravity.pages_written` from an interrupted run, it is our own partial work. Carry on.
4. **Otherwise someone edited it by hand.**
   - Text inside `<!-- human -->…<!-- /human -->` blocks is always kept, so edits there are fine.
   - If the page was also edited outside those blocks, tell the user what changed and ask:
     - **overwrite** the edit;
     - **skip** this page this time (it stays as it is, flagged in the report); or
     - **keep the edit as a human note** by wrapping the edited text in human markers, then update the page around it.

### Step 6: Show the plan

Show, in one message:
- the T0 changes, key by key with old → new values, or "T0 unchanged (compared with T0.last.yaml)" (including its base file, if it uses `extends`);
- repos added to or removed from collections;
- the changed sources, with old → new revision and the number of files;
- the pages to update, add and delete, each with a short reason;
- whether the skill and the HTML will be refreshed;
- every `$ command` that will run.

Then:
- **Large change:** if the plan touches more than 60% of the pages, or `knowledgebase.depth` changed, say that a fresh `/bigbang` may give a better result. Let the user choose.
- **`--dry-run`:** stop here.
- **`$ command` sources:** if any will run and `safety.commands` is `ask`, ask once before running them. On a no, mark them "not checked" and carry on with the rest.
- **Otherwise** say that you are starting and go on without asking. For runs nobody is watching, see "Unattended runs" below.

Then set `state.json` `"status": "updating"` and `"gravity": { "started": <now>, "pages_written": [] }`.

### Step 7: Read the changes

For each changed source, acquire the new revision as in `<bigbang>/references/sources.md` (pull or re-clone, fetch, read, run), applying excludes and redaction.

Write focused notes to `.bigbang/notes/<id>.md`. Cover only the changes: what each added, modified or deleted file means, with `path#L` citations. **The existing KB pages are your baseline**, so you don't need to re-survey unchanged parts.

For new sources from step 2, run the full bigbang survey.

### Step 8: Update the pages

Follow `<bigbang>/references/knowledgebase.md` for the format and the audience layering (plain language first). Write each page with your file-writing tool, not through a shell command: Windows limits how long a command can be.

- **Update in place.**
  - Keep the page's structure, and every section whose citations still hold.
  - Rewrite only the sections the change touches.
  - Remove facts whose cited file or source is gone.
  - Add new facts, with citations.
- **Keep every human block** exactly as written, in its section. If its section no longer exists, put it at the end of the page under `## Notes from the team`.
- **Update `updated`** in the frontmatter. Update `summary` if it is no longer accurate.
- **New pages:** write them in full, as bigbang would.
- **Deleted pages:** remove them, and fix or remove every link to them in other pages.
- **Redaction** runs again on everything you write.
- **Cascade.** After the direct updates, apply the cascade rules in `impact.md` (index, overview, architecture, glossary, open questions, sources).
- **Check the citations** of every page written in this run, as bigbang does ("Check the citations" in `knowledgebase.md`), against the new revisions. Fix what fails before step 9.
- **Record progress.** After writing each page, add its path to `state.json` `gravity.pages_written`, so an interrupted run can resume.

### Step 9: Changelog and project skill

1. **Add a changelog entry** at the top of `changelog.md`, in the format from `knowledgebase.md`:
   - **What changed in the project** comes first. Write it in plain language, leading with the effect on users or the business. Every item has a citation.
   - Then the pages updated, added and removed, and the source revision ranges.
2. **Refresh the project skill** if `impact.md` says so. Re-fill the template as in `<bigbang>/references/project-skill.md` and write `<root>/skills/<slug>/SKILL.md`. If `state.install` records an installed copy, reinstall it as in `<bigbang>/references/install.md`.

### Step 10: HTML

If `knowledgebase.html` is true:
- regenerate the HTML for every page written or added;
- delete the HTML for deleted pages;
- regenerate `assets/nav.js` if pages were added, removed or renamed.

Follow `<bigbang>/references/html.md`.

### Step 11: Save state and report

Write these **last** (see "Write the revisions last" in `knowledgebase.md`):

1. `manifest.json`: updated entries, new hashes, removed pages gone, `generated` set to now.
2. `provenance.json`: replace the entries of every page written, and drop deleted pages.
3. `inventory/<id>.json` for changed `local` sources. Delete inventories of removed sources.
4. `T0.last.yaml`: the current T0, resolved with its base when it uses `extends` (as bigbang step 9).
5. `state.json`:
   - new revisions and `t0_hash`;
   - `collections` with the new repo lists;
   - removed sources gone;
   - a `history` entry;
   - `"status": "complete"`;
   - remove the `gravity` field.

**Publish to universe**, as in bigbang step 9: from the hub root, run `npx bigbang-kb announce <slug>`. The universe moves the project's agent to the updated knowledge base. It does nothing when no universe is configured or running on this machine, and a failure never fails the run. Skip it in unattended runs (see below).

**Report** in plain language:
- what changed in the project, in 2–5 bullets that mirror the changelog entry;
- the pages updated, added and removed, as counts plus a link to `changelog.md`;
- pages skipped because of hand edits;
- sources that failed and why;
- whether the skill was refreshed;
- what the publish step said, in one line.

## Unattended runs

gravity may run with nobody watching: a scheduled job, a CI pipeline, or an AI tool in headless mode. The request or the environment says so. In that case:

- Don't ask anything in step 6. With `--dry-run`, just print the plan.
- **Never run `$ command` sources** unless `safety.commands` is `allow`. Mark them "not checked".
- **Never overwrite a hand-edited page.** Skip it and list it in the report.
- **Never start a fresh `/bigbang`,** even for large changes. Recommend one in the report.
- **Don't publish to universe.** The changes still need review; the hub's publish-on-merge job publishes them once they are merged.
- End with the report. The job that ran gravity decides what to do with the changes, e.g. open a pull request.

## Rules

All of bigbang's rules apply. Never invent; be read-only towards sources; read schemas only; no secrets in the output.

In addition:

- **Change only what changed.** Don't restyle, reorder or "improve" pages and sections that no change touched. Small, reviewable diffs are the point.
- **Keep page paths stable.** Other pages, the skill and people's bookmarks link to them.
- **Never lose human notes.**
- **The changelog is append-only.** Never edit past entries.
