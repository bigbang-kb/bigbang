---
name: bigbang
description: Builds a standardized knowledge base and a project-specific assistant skill for one software project from its T0.yaml (git repos, CI/CD, package registries, API specs and gateways, databases, docs, infrastructure, monitoring). Use when the user runs /bigbang, asks to create or initialize a T0.yaml, or wants a knowledge base or project skill generated for a project.
---

# bigbang

bigbang turns one project's scattered engineering artifacts into:

- `knowledgebase/`: a standardized, cited knowledge base;
- `skills/<slug>/`: a skill that answers questions about the project, e.g. `/sample`;
- `.bigbang/`: state that `/gravity` uses to keep the knowledge base up to date.

All three are written **next to the T0.yaml**. The project skill is also installed into the AI tool you are running in, when possible.

This skill is instructions only. Use whatever your tool offers to read files, list folders, run shell commands, fetch URLs and call MCP servers. Where a step names an optional capability (such as subagents) and your tool lacks it, do the step the plain way.

Files in this skill folder (`<skill>` below means the folder containing this SKILL.md):

| File | Read it when |
|---|---|
| `T0.yaml` | Writing a new T0 (the template) |
| `t0.schema.json` | Step 1, checking a T0 |
| `references/sources.md` | Steps 3 and 4, reading sources |
| `references/safety.md` | Before step 3, and before writing any KB file |
| `references/knowledgebase.md` | Step 5, writing the KB |
| `references/project-skill.md` | Step 6, writing the project skill |
| `references/install.md` | Step 7, installing the project skill |
| `references/html.md` | Step 8, only if `knowledgebase.html: true` |
| `references/init.md` | Running `/bigbang init` |

Read a reference when you reach its step, not all at once.

## What the user typed

The text after `/bigbang` decides what to do:

| Input | Action |
|---|---|
| A path ending in `.yaml` or `.yml` | Bang that T0. |
| `init [folder]` | Draft a T0 by scanning `folder` (default: current folder). Follow `references/init.md`. |
| A name, e.g. `sample` | Use `projects/<name>/T0.yaml` under the current folder. If it doesn't exist, offer to run init for that name. |
| Nothing | Use `./T0.yaml` if it exists. Otherwise list every `projects/*/T0.yaml` and ask which one. If there are none, offer init. |

**If `knowledgebase/` already exists** next to the T0 and has a `manifest.json`, don't rebuild. Tell the user the project already exists and that `/gravity` updates it. Rebuild only if they explicitly ask for a fresh bang. In that case, after confirming:

1. **Save the human notes.** If any page contains `<!-- human -->` blocks, copy each block, with its page path and section heading, to a temporary file outside `knowledgebase/`.
2. **Save the changelog.** Copy the existing entries of `changelog.md`.
3. **Delete** `knowledgebase/`, `skills/<slug>/` and `.bigbang/`.
4. **Run the bang.**
5. **Restore the human notes.** Put each human block back into the same page and section, if they still exist. List any block that couldn't be placed.
6. **Restore the changelog.** Put the saved changelog entries back below the new bang entry.

**If `.bigbang/state.json` exists with `"status": "in-progress"`**, a previous run was interrupted. Offer to resume from the first step not listed in `completed_steps`, reusing `.bigbang/cache/` and `.bigbang/notes/`.

**If it says `"status": "updating"`**, a `/gravity` run was interrupted. The knowledge base is intact, so suggest running `/gravity` again rather than a new bang.

## The bang

Below, `<root>` means the folder that contains the T0.yaml, and `<slug>` is the project slug.

### Step 1: Load and check the T0

1. Parse the YAML. Check it against `<skill>/t0.schema.json`. Report every violation with its path (e.g. `sources.repos.api: 'from' is required`) and stop.
2. Then run the checks the schema can't do:
   - **Unique ids.** Source ids are unique across all groups.
   - **References resolve.** Every `<id>:<path>` form in a `from` points to an id that exists.
   - **Env vars are set.** Every `${env:NAME}` used anywhere is set in the environment. Check that it exists; never print its value.
   - **Local paths exist.** Every local path in `from` exists, resolved relative to `<root>`.
3. Derive the slug from `project.slug`, else from `project.name`:
   - lowercase it;
   - replace each run of characters other than `a-z0-9` with `-`;
   - trim `-` from both ends.
4. Fill defaults for omitted settings:
   - `knowledgebase`: `depth: standard`, `diagrams: mermaid`, `html: false`;
   - `assistant`: `name: <slug>`, `install: true`;
   - `gravity`: `triggers: [manual]`;
   - `safety`: `redact_secrets: true`, `commands: ask`.

On any error, stop before reading any source. Quote the offending key and say how to fix it.

### Step 2: Show the run plan and confirm

Show the user, in one message:

- the project name and slug, and the output folders (`<root>/knowledgebase`, `<root>/skills/<slug>`, `<root>/.bigbang`);
- a table of sources: id, group, how it will be read (local, git clone, URL fetch, MCP, package lookup, command), and `ref` if set;
- every `$ command` exactly as it will run, after `${env:...}` expansion is applied **inside the shell**. Show `${env:NAME}`, not the value;
- the depth, and whether HTML and the skill install are on.

Then ask once to proceed.

If `safety.commands` is `ask`, this confirmation covers the commands listed. If it is `deny`, mark command sources as skipped.

Then create `<root>/.bigbang/` and write `state.json` with `"status": "in-progress"` and `"completed_steps": []` (format in `references/knowledgebase.md`). Write `<root>/.bigbang/.gitignore` containing `cache/` and `notes/`.

After each step below, append its number to `completed_steps`.

### Step 3: Acquire sources

Follow `references/sources.md` and `references/safety.md`.

- Each source gets a kind and a revision, recorded in `state.json`:
  - git: the commit SHA;
  - a local path inside a git work tree: its HEAD SHA;
  - anything else: a content hash, or the fetch time plus ETag.
- Remote material goes into `<root>/.bigbang/cache/<id>/`. Local paths are read in place.
- For a local source that is **not** in a git work tree, also write `.bigbang/inventory/<id>.json`, so `/gravity` can see which files changed.
- **A source that fails is recorded and skipped; the run continues.** Failures include a clone error, missing MCP server, denied command or HTTP error. Record the reason in `state.json` and say it in `sources.md` and `open-questions.md`. Stop the run only if every source failed.

### Step 4: Survey each source

For each acquired source, follow the survey checklist in `references/sources.md`. Write compact notes to `<root>/.bigbang/notes/<id>.md`:

- what it is;
- its components and entry points;
- artifacts found, with paths;
- key facts with `path#Lline` citations;
- anything unclear.

Keep the notes factual and short, about 100–300 lines per source. They are your working memory. **Later steps build the KB from the notes**, and open source files only to confirm a detail or get a citation. That keeps large projects within your context window.

If your tool can run subagents or parallel tasks, survey sources in parallel, one per source, each writing its own notes file. Otherwise go one at a time.

### Step 5: Write the knowledge base

Follow `references/knowledgebase.md` for:
- the fixed layout and page format;
- citations;
- what each page must contain;
- how `depth` changes what you read.

Apply redaction (`references/safety.md`) to everything you write.

Write the first entry of `changelog.md`. Write `manifest.json` last, listing every page with its hash.

### Step 6: Write the project skill

Follow `references/project-skill.md`. Fill `<skill>/templates/project-skill.SKILL.md` and write it to `<root>/skills/<slug>/SKILL.md`.

### Step 7: Install the project skill

If `assistant.install` is true, follow `references/install.md`.

### Step 8: HTML site

Only if `knowledgebase.html` is true: follow `references/html.md` and write `<root>/knowledgebase/html/`.

### Step 9: Finish

1. Write `<root>/.bigbang/provenance.json` (format in `references/knowledgebase.md`).
2. Copy the T0 file byte for byte to `<root>/.bigbang/T0.last.yaml`. `/gravity` compares the T0 against it.
3. Update `state.json`:
   - set `"status": "complete"`;
   - record the finish time;
   - add a `history` entry for this run.
4. Report to the user, briefly:
   - the pages written, as a count plus the path to `index.md`;
   - the sources skipped and why;
   - the number of open questions;
   - where the skill was installed and how to call it (`/<slug>`);
   - that `/gravity` keeps the KB current, and `/gravity <slug> --check` shows whether it is behind;
   - that the folder is ready to commit, except `.bigbang/cache/` and `.bigbang/notes/`, which are git-ignored.

## Rules that apply throughout

- **Never invent.** Every fact in the KB comes from a source and carries a citation. Mark inferences as `(inferred)`. If a page or section has no source material, leave it out and add it to `open-questions.md`.
- **Read-only towards sources.** Never modify, commit to, or push to a source repo, wiki, database or any system you read from. Don't run commands other than those in `$ command` sources, plus read-only helpers: `git clone`, `git rev-parse`, `git log`, listing files and computing hashes.
- **Schema, not data.** For databases, read structure only. Never read or copy row data.
- **No secrets in output.** Follow `references/safety.md`. Never print secrets in chat either.
- **Paths.** Resolve paths in T0 relative to `<root>`. Write paths in the KB and state files with forward slashes, relative to `<root>` or to the source root.
- **Ask, don't guess, about scope.** Ask the user when something about scope is ambiguous, e.g. a monorepo with unrelated projects. Don't ask about things you can find out by reading.
