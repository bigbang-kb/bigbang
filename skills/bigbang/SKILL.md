---
name: bigbang
description: Builds a standardized knowledge base and a project-specific assistant skill for one software project from its T0.yaml (a single repo up to a whole git project of 100+ repos, plus shared libraries, docs, environments and live log or monitoring systems). Use when the user runs /bigbang, asks to create or initialize a T0.yaml, or wants a knowledge base or project skill generated for a project.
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
| `examples/large-project.T0.yaml`, `examples/hub.T0.base.yaml` | Writing a T0 for a large project, or a base T0 (`projects/T0.base.yaml`) |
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
| `init [folder \| repo-url \| project-url \| wiki-page]` | Draft a T0 by scanning a folder (default: current folder), from one repo's URL, by listing a git host project's repos, or by reading a project's wiki page. Follow `references/init.md`. |
| A name, e.g. `sample` | Find `projects/<name>/T0.yaml` in the hub (see "Finding the hub" below). If it doesn't exist, offer to run init for that name. |
| Nothing | Use `./T0.yaml` if it exists. Otherwise find the hub, list every `projects/*/T0.yaml` in it and ask which one. If there are none, offer init. |

**Finding the hub.** The hub is the folder that holds `projects/`; it can be any repository, and nothing records where it is. To find it, start in the current folder and move up one parent at a time. Stop at the first folder that contains `projects/<name>/T0.yaml` (for a name) or a `projects/` folder with at least one `*/T0.yaml` (otherwise). Don't go above the root of the git repository the current folder is in. That way names work from the hub root, from `projects/`, or from inside any project folder. If no hub is found, say where you looked and ask for the T0's path.

`projects/T0.base.yaml` is a base T0 (see `examples/hub.T0.base.yaml`), not a project: never list or bang it.

**If `knowledgebase/` already exists** next to the T0 and has a `manifest.json`, don't rebuild. Tell the user the project already exists and that `/gravity` updates it. Rebuild only if they explicitly ask for a fresh bang. In that case, after confirming:

1. **Save the human notes.** If any page contains `<!-- human -->` blocks, copy each block, with its page path and section heading, to a temporary file outside `knowledgebase/`.
2. **Save the changelog.** Copy the existing entries of `changelog.md`.
3. **Delete** `knowledgebase/`, `skills/<slug>/` and `.bigbang/`.
4. **Run the bang.**
5. **Restore the human notes.** Put each human block back into the same page and section, if they still exist. List any block that couldn't be placed.
6. **Restore the changelog.** Put the saved changelog entries back below the new bang entry.

**If `.bigbang/state.json` exists with `"status": "in-progress"`**, a previous run was interrupted. Offer to resume from the first step not listed in `completed_steps`, reusing the cache and `.bigbang/notes/`.

**If it says `"status": "updating"`**, a `/gravity` run was interrupted. The knowledge base is intact, so suggest running `/gravity` again rather than a new bang.

## The bang

Below, `<root>` means the folder that contains the T0.yaml, and `<slug>` is the project slug.

### Step 1: Load and check the T0

1. Parse the YAML. Check it against `<skill>/t0.schema.json`. Report every violation with its path (e.g. `sources.project.api: 'from' is required`) and stop. A file with `base: true` is a base for other T0s, not a project: say so and stop.
2. **Resolve `extends`.** If set, load the base file (relative to the T0) and check it against the schema too. It must have `base: true`. Merge it in:
   - maps (`environments`, `glossary`, `sources.shared`, `sources.docs`, `live`, `safety`, `knowledgebase`) merge by key, with the project T0 winning;
   - `conventions` are joined, base first.

   Every later step works on this **resolved T0**. Remember the base's path; it is recorded in `state.json`.
3. Then run the checks the schema can't do:
   - **Unique ids.** Source ids are unique across all sections. Repo ids from collections are checked after expansion in step 2.
   - **Environments exist.** Every `env` on a source, `env` on a live system and key of `urls` (other than `all`) is an id in `environments`, when `environments` is set.
   - **References resolve.** Every `<id>:<path>` form in a `from` points to an id that exists.
   - **Env vars are set.** Every `${env:NAME}` used anywhere is set in the environment. Check that it exists; never print its value.
   - **Local paths exist.** Every local path in `from` exists, resolved relative to `<root>`.
4. Derive the slug from `project.slug`, else from `project.name`:
   - lowercase it;
   - replace each run of characters other than `a-z0-9` with `-`;
   - trim `-` from both ends.
5. Fill defaults for omitted settings:
   - `knowledgebase`: `depth: standard`, `diagrams: mermaid`, `html: false`;
   - `assistant`: `name: <slug>`, `install: true`;
   - `gravity`: `triggers: [manual]`;
   - `safety`: `redact_secrets: true`, `commands: ask`, `live: allow`;
   - sources in `shared`: `depth: quick` unless they set their own.

On any error, stop before reading any source. Quote the offending key and say how to fix it.

### Step 2: Show the run plan

First **expand collections** (`references/sources.md`, "Collections"): list the repos of every source whose `from` is a whole project, org, group or folder, apply `repos`, skip archived repos, and turn each repo into its own source with the repo name (plus `prefix`) as its id. If an expanded id clashes with another source, stop and suggest a `prefix`.

Show the user, in one message:

- the project name and slug, the base file if `extends` is used, and the output folders (`<root>/knowledgebase`, `<root>/skills/<slug>`, `<root>/.bigbang`);
- the cache folder that clones and snapshots will go into ("Where fetched material goes" in `references/sources.md`), and the repos already in it;
- a table of sources: id, section (project, shared, docs), how it will be read (local, git clone, URL fetch, MCP, package lookup, command), and `ref` if set. A collection is one row with its repo count ("parcel: 97 repos"), followed by the list of repo names, compact;
- the environments, and the live systems with how each is reached (MCP, command, links only). Live systems are not read for content; say so;
- that `shared` sources are read only if the project uses them, at the version it uses (decided in step 3);
- every `$ command` exactly as it will run, after `${env:...}` expansion is applied **inside the shell**. Show `${env:NAME}`, not the value;
- the depth, and whether HTML and the skill install are on.

Then say that you are starting, e.g. "Downloading 1 repository and building the knowledge base…", and **go on without asking**. Running `/bigbang` is the go-ahead to clone, fetch and write the output.

**The one exception is `$ command` sources**, which run arbitrary commands on the user's machine. If the plan has any and `safety.commands` is `ask`, ask once before starting. A yes covers the commands listed; on a no, mark those sources as skipped and carry on with the rest. If it is `deny`, mark them as skipped without asking.

Then create `<root>/.bigbang/` and write `state.json` with `"status": "in-progress"` and `"completed_steps": []` (format in `references/knowledgebase.md`). Write `<root>/.bigbang/.gitignore` containing `cache/` and `notes/`. Write `<root>/.gitattributes` containing `* text=auto eol=lf`, unless it exists, so git keeps LF line endings in the T0, the knowledge base and the state on every machine.

After each step below, append its number to `completed_steps`.

### Step 3: Acquire sources

Follow `references/sources.md` and `references/safety.md`.

- Each source gets a kind and a revision, recorded in `state.json`:
  - git: the commit SHA;
  - a local path inside a git work tree: its HEAD SHA;
  - anything else: a content hash, or the fetch time plus ETag.
- **Order:** acquire `project` and `docs` sources first. Then, for each `shared` source, find whether and at which version the project uses it, **before** acquiring it ("Shared sources: who uses them, and which version" in `references/sources.md`). Unused shared sources are not cloned or read. Used ones are read at the version in use.
- Remote material goes into the cache: `BIGBANG_CACHE` if set, else `<hub>/.bigbang-cache/` in a hub, else `<root>/.bigbang/cache/`. Git clones there are shared between projects ("Where fetched material goes" in `references/sources.md`). Record each source's cache folder in `state.json`. Local paths are read in place.
- Large wiki spaces are read tree first, then by relevance ("Large docs sources" in `references/sources.md`). For those, also write `.bigbang/inventory/<id>.json` with the pages read and skipped.
- For a local source that is **not** in a git work tree, also write `.bigbang/inventory/<id>.json`, so `/gravity` can see which files changed.
- Collections: record the expanded repo list in `state.collections.<id>` (format in `references/knowledgebase.md`).
- **A source that fails is recorded and skipped; the run continues.** Failures include a clone error, missing MCP server, denied command or HTTP error. Record the reason in `state.json` and say it in `sources.md` and `open-questions.md`. Stop the run only if every source failed.

### Step 4: Survey each source

For each acquired source, follow the survey checklist in `references/sources.md`. Write compact notes to `<root>/.bigbang/notes/<id>.md`:

- what it is;
- its components and entry points;
- artifacts found, with paths;
- key facts with `path#Lline` citations;
- what it **seems to be and how it relates to the rest**: its role (API, batch job, library, front end, gateway config, access policy, database migrations, deployment config, documentation), whether it is internal or external, which components it configures or depends on, and where it is deployed. Give the evidence for each, e.g. `deploy/habitat/plan.sh#L3` or "name ends in -gw and routes to booking-api";
- anything unclear.

A source can hold several components (a monorepo). Find them first and note each one: every component gets its own page in step 5 ("Components" in `references/knowledgebase.md`).

Notes on `shared` sources cover only what this project uses: which repos use it at which version, the version read, the parts of the API it calls, the settings it configures. In every source, including READMEs and `docs/` folders inside code repos, record where docs disagree with the code.

Keep the notes factual and short, about 100–300 lines per source. They are your working memory. **Later steps build the KB from the notes**, and open source files only to confirm a detail or get a citation. That keeps large projects within your context window.

If your tool can run subagents or parallel tasks, survey sources in parallel, one per source, each writing its own notes file. Otherwise go one at a time.

### Step 5: Write the knowledge base

Follow `references/knowledgebase.md` for:
- the fixed layout and page format;
- citations;
- what each page must contain;
- how `depth` changes what you read.

Apply redaction (`references/safety.md`) to everything you write.

Inferences become part of the KB, not guesses hidden in prose: each component's role, exposure, related sources and the evidence for them go into `manifest.json` and onto its page. `notes` in the T0 override any inference.

Write the first entry of `changelog.md`. Then **check the citations** ("Check the citations" in `references/knowledgebase.md`): every cited path exists and every line range is within its file, and a sample of cited lines says what the page claims. Fix what fails. Write `manifest.json` last, listing every page with its hash.

### Step 6: Write the project skill

Follow `references/project-skill.md`. Fill `<skill>/templates/project-skill.SKILL.md` and write it to `<root>/skills/<slug>/SKILL.md`.

### Step 7: Install the project skill

If `assistant.install` is true, follow `references/install.md`.

### Step 8: HTML site

Only if `knowledgebase.html` is true: follow `references/html.md` and write `<root>/knowledgebase/html/`.

### Step 9: Finish

1. Write `<root>/.bigbang/provenance.json` (format in `references/knowledgebase.md`).
2. Write the T0 to `<root>/.bigbang/T0.last.yaml`, so `/gravity` can compare against it. Without `extends`, copy it byte for byte. With `extends`, write the **resolved** T0 (base merged in) as YAML, so a change to the base also shows up as a T0 change.
3. Update `state.json`:
   - set `"status": "complete"`;
   - record the finish time;
   - add a `history` entry for this run.
4. **Publish to universe.** From the hub root, run `npx bigbang-kb announce <slug>`. It sends the knowledge base to a universe if one is configured (`BIGBANG_UNIVERSE_URL`) or running on this machine, and does nothing otherwise. The universe then creates or updates the project's agent. If Node isn't available, skip this and say that `npx bigbang-kb announce <slug>` publishes later. A failure here never fails the run: report it in one line.
5. Report to the user, briefly:
   - the pages written, as a count plus the path to `index.md`;
   - the sources skipped and why;
   - the number of open questions;
   - if the T0 has no `environments` and the KB inferred some, a ready-to-paste `environments:` block for the T0, so the next run can rely on it;
   - where the skill was installed and how to call it (`/<slug>`);
   - what the publish step said, in one line, e.g. "Published to universe: agent Online Boutique created", or "No universe found";
   - that `/gravity` keeps the KB current, and `/gravity <slug> --check` shows whether it is behind;
   - that the folder is ready to commit, except `.bigbang/notes/` and the cache, which are git-ignored.

## Rules that apply throughout

- **Never invent.** Every fact in the KB comes from a source, a convention or a note in the T0, and carries a citation. Mark inferences as `(inferred)` and record their evidence. If a page or section has no source material, leave it out and add it to `open-questions.md`.
- **Read-only towards sources.** Never modify, commit to, or push to a source repo, wiki, database or any system you read from.
- **Live systems are not sources.** bigbang does not read logs, metrics or tickets to build the KB. It may note identifiers that a live system exposes (log index names, dashboard names, alert rules) when they are in the sources or a quick read-only listing shows them, never data. Don't run commands other than those in `$ command` sources, plus read-only helpers: `git clone`, `git rev-parse`, `git log`, listing files and computing hashes. The one exception is the publish step's `npx bigbang-kb announce`.
- **Schema, not data.** For databases, read structure only. Never read or copy row data.
- **No secrets in output.** Follow `references/safety.md`. Never print secrets in chat either.
- **Paths.** Resolve paths in T0 relative to `<root>`. Write paths in the KB and state files with forward slashes, relative to `<root>` or to the source root.
- **Write files with your file-writing tool,** one page per call. Don't pass page contents through a shell command: Windows limits how long a command can be, and quoting can corrupt the text. If the shell is all you have, write one file per command, and split a long page into several appends.
- **Tell the user about their project, not about your work.** Keep progress messages short and say what is happening ("Reading 12 services…"). Leave out internal checks, retries that succeeded and how you read the command. Always report what affects the result: skipped or failed sources, and anything the user must fix.
- **Say "run bigbang" to the user,**.
- **Ask, don't guess, about scope.** Ask the user when something about scope is ambiguous, e.g. a monorepo with unrelated projects. Don't ask about things you can find out by reading.
