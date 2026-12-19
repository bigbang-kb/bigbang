# universe

A web app where anyone in a company picks a project's agent from a dropdown and asks it about that project. Each agent answers from the knowledge base [bigbang](../README.md) built for the project.

> **Status: early.** Universe receives what bigbang publishes, creates an agent for every project, and lets you chat with it. Agents can check details in the projects' source code, answers cite the pages and lines the agent read, and an evaluation measures how well the agents answer. Try it, and tell us what breaks.

## How it works

**bigbang** understands a project and publishes its knowledge. **Universe** owns the agents: it creates, updates, archives and runs them, from its own template and settings. Nobody creates an agent by hand.

1. You run `/bigbang <project>` (or `/gravity <project>`) in a hub.
2. Its last step runs `npx bigbang-kb announce <project>`, which sends the project's knowledge base to universe as one bundle.
3. Universe stores the bundle as a new snapshot, switches the project to it, and creates the project's agent if it doesn't have one yet.

The agent shows up in the dropdown on its own. Universe never reads the hub's folders, and it serves one hub.

| bigbang does | universe does |
|---|---|
| `/bigbang`, first knowledge base | creates the project's agent (version 1) |
| `/gravity`, updated knowledge base | switches the agent to the new snapshot |
| `announce --withdraw` | archives the agent (its knowledge stays readable) |
| publishes a withdrawn project again | restores the same agent |

The agent gets a new version when universe's template or settings change, or when the team changes `assistant.persona` in the T0.

The bundle's format is [`src/schema/publication.v1.json`](src/schema/publication.v1.json).

## Answers and citations

An agent answers by searching and reading its project's knowledge base, then cites what it used. Each citation is checked against what the agent actually read in the conversation:
- **green** means it read that page (or section, or those source lines) before citing it; click a page citation to open the page beside the chat, and a source citation to open those lines on GitHub, GitLab, Bitbucket or Azure DevOps;
- **grey, struck through** means it didn't, for example a real page it never opened. Treat those statements with care.

A conversation keeps the agent version it started with, and each answer uses the knowledge that was current when it started, even if bigbang publishes an update meanwhile.

## Source code

To confirm a detail, an agent can read its project's source files, at the exact revision the knowledge base was built from. The code beats the knowledge base: if they disagree, the agent says so, and that the knowledge base may need a `/gravity` run.

- **Which sources:** the git repositories in the T0, by their `from` URL. Universe keeps a small copy of each (a bare, partial clone in `<data dir>/sources`) and fetches it in the background when a project is published or universe starts. A source that's only a folder on someone's machine can't be read; the agent answers from the knowledge base.
- **What it never reads:** secrets and other files bigbang never reads either (`.env` files, keys and certificates, `secrets/` folders, credentials files, ...), plus everything in the T0's `safety.exclude` and each source's `exclude`. Symbolic links, binary files and files over 1 MB are refused too. One read returns at most 400 lines.
- **Private repositories:** universe never asks for credentials. Mount a folder with git credentials (an SSH key and `known_hosts`, or a `.git-credentials` file with a read-only token) and set `UNIVERSE_GIT_HOME` to it. Git runs with that folder as its home and never prompts.
- **Which hosts:** only `https://` and `ssh` remotes. Set `UNIVERSE_GIT_ALLOWED_HOSTS` to limit them, for example to `github.com,gitlab.example.com`.

Set `UNIVERSE_READ_SOURCES=false` to keep agents to the knowledge base.

## History and feedback

- **History:** the sidebar lists your earlier conversations with the agent; click one to reopen and continue it. A conversation belongs to the browser that started it (a cookie), so other people don't see it. That keeps conversations apart; it isn't access control (see [Who can see what](#deployment-modes)).
- **Feedback:** thumbs up or down under each answer, with an optional note on what was wrong.
- **Question log:** `GET /api/export/questions?from=2026-12-01T00:00:00Z&to=...` returns every answer as one JSON line: the question, the answer, the model, the tools it used, its citations and their checks, and any feedback. In shared mode it needs the publish token (`Authorization: Bearer ...`). Use it to review answers and to find questions worth adding to the [evaluation](eval/README.md).

With `UNIVERSE_LOGGING=false` the export is off, and tool inputs and feedback notes aren't stored. Conversations are still kept, so people can reopen them.

## Run it with Docker

### The ready-made image

No clone, no build: put your API key in a `.env` file and start the image.

```bash
echo "ANTHROPIC_API_KEY=..." > .env
docker run -d --name universe --restart unless-stopped \
  -p 127.0.0.1:4100:4100 --env-file .env \
  -v universe-data:/data \
  ghcr.io/bigbang-kb/universe:latest
```

In Windows PowerShell:

```powershell
Set-Content -Path .env -Value "ANTHROPIC_API_KEY=..." -Encoding ascii
docker run -d --name universe --restart unless-stopped `
  -p 127.0.0.1:4100:4100 --env-file .env `
  -v universe-data:/data `
  ghcr.io/bigbang-kb/universe:latest
```

(Not `echo ... > .env`: Windows PowerShell 5.1 writes that as UTF-16, and Docker refuses the file with "invalid utf8 bytes".)

Open http://127.0.0.1:4100, then run `/bigbang` in a hub on the same machine, or `npx bigbang-kb announce --all` in a hub banged earlier. The agents appear on their own.

- **What the options do:** `-v universe-data:/data` keeps the database and the copies of the source code in a volume, so they survive updates. `127.0.0.1:` keeps universe reachable from this machine only, which matters in local mode, where publishing needs no token. `--env-file` keeps your key out of your shell history.
- **Other settings** go in the same `.env`, one `NAME=value` per line: [`.env.example`](.env.example) lists them all, and [Settings](#settings) describes them. Leave out `UNIVERSE_PORT` and `UNIVERSE_DATA_DIR`. To use another port, change the first number: `-p 127.0.0.1:4200:4100`.
- **The log:** `docker logs -f universe`.
- **Update:** `docker pull ghcr.io/bigbang-kb/universe:latest`, then `docker rm -f universe` and the same `docker run` command. The data stays in the volume. To stay on one version, use its tag (e.g. `:0.1.0`) instead of `latest`.
- **Private repositories:** add `-v /path/to/git-home:/git-home:ro` and `UNIVERSE_GIT_HOME=/git-home` in `.env` (see [Source code](#source-code)).

### With docker compose, from the repository

```bash
cd universe
cp .env.example .env              # then put your API key in .env (it's git-ignored)
docker compose up -d --build      # builds the image here; http://127.0.0.1:4100
```

- **Settings** go in `.env` as above. After changing it, run `docker compose up -d` again (`docker compose restart` doesn't re-read it).
- **The port** is published on `127.0.0.1` only. To use another one, set `UNIVERSE_HOST_PORT=4200` in `.env`.
- **A local model:** `docker compose --profile ollama up -d` also starts Ollama; the compose file says how to point universe at it.
- **The published image instead of building:** `docker compose pull`, then `docker compose up -d`.

### Data, backup and restore

Everything universe keeps is in Docker volumes. With `docker run` as above, it's all in `universe-data`. With compose, there are two:

| Volume | Holds | If lost |
|---|---|---|
| `universe-data` | The database: snapshots of the knowledge bases, agents, conversations and feedback | Conversations and feedback are gone. Knowledge comes back when the hubs publish again (`npx bigbang-kb announce --all`). |
| `universe-sources` | Copies of the projects' git repositories | Nothing: they're fetched again. |

**Back up** the database while universe runs (SQLite makes a consistent copy):

```bash
docker compose exec universe node -e "new (require('better-sqlite3'))('/data/universe.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker compose cp universe:/data/backup.db ./universe-backup.db
docker compose exec universe rm /data/backup.db
```

**Restore:** stop universe, copy the backup in (owned by universe's user, without the old database's leftover `-wal` and `-shm` files), and start it again.

```bash
docker compose stop universe
docker compose run --rm --no-deps --user root -v "$PWD/universe-backup.db:/backup.db:ro" --entrypoint sh universe \
  -c "cp /backup.db /data/universe.db && rm -f /data/universe.db-wal /data/universe.db-shm && chown node:node /data/universe.db"
docker compose start universe
```

In PowerShell, write `${PWD}` for `$PWD` and put the command on one line.

**With `docker run`:** use `docker exec universe ...` and `docker cp universe:/data/backup.db ...` for the backup. To restore, `docker stop universe`, then run the same copy command with `docker run --rm --user root -v universe-data:/data -v "$PWD/universe-backup.db:/backup.db:ro" --entrypoint sh ghcr.io/bigbang-kb/universe:latest -c "..."`, and `docker start universe`.

`docker compose down` keeps the volumes; `docker compose down -v` deletes them, and all the data with them.

## Run it without Docker

Node 22.9 or later.

```bash
cd universe
npm install
npm run build
cp .env.example .env     # then put your API key in .env
npm start                # http://127.0.0.1:4100
```

`npm start` and `npm run dev` read `.env` too. A variable set in your shell wins over the same one in `.env`.

Set the API key for the model provider you use (see [Models](#models)). Without one, universe still runs and shows the knowledge bases; chat answers with an error that says what's missing.

For development, `npm run dev` starts the server and the Vite dev server (http://127.0.0.1:5173) together.

Then run `/bigbang` in a hub on the same machine. `npx bigbang-kb announce` finds a universe on `127.0.0.1:4100` without any settings. To publish a hub that was banged earlier, run `npx bigbang-kb announce --all` in it.

## Settings

All settings are environment variables.

| Variable | Default | What it does |
|---|---|---|
| `UNIVERSE_MODE` | `local` | `local` or `shared`; see below. |
| `UNIVERSE_PORT` | `4100` | The port to listen on. |
| `UNIVERSE_HOST` | `127.0.0.1` (`0.0.0.0` in a container) | The address to listen on. |
| `UNIVERSE_PUBLISH_TOKEN` | none | The token bigbang must send to publish. Required in shared mode, at least 16 characters. |
| `UNIVERSE_TRUSTED_PROXY` | none | Shared mode: the proxy's addresses (IPs or CIDR ranges, comma-separated). Only requests from them may name the user in `X-Forwarded-User`. |
| `UNIVERSE_DATA_DIR` | `./data` | Where the database and the copies of the sources are kept. |
| `UNIVERSE_MODEL` | `anthropic:claude-sonnet-5-5` | The model every agent uses, as `provider:model`. |
| `UNIVERSE_EFFORT` | `medium` | How hard agents think: `low` to `max`. |
| `UNIVERSE_MAX_STEPS` | `12` | The most tool calls and replies in one answer. |
| `UNIVERSE_REQUEST_TIMEOUT_MS` | `120000` | How long one answer may take. |
| `UNIVERSE_TOOL_TIMEOUT_MS` | `15000` | How long one tool call (search, read a page or a file) may take. |
| `UNIVERSE_READ_SOURCES` | `true` | Whether agents may read the projects' source code; see [Source code](#source-code). |
| `UNIVERSE_GIT_ALLOWED_HOSTS` | any | The git hosts universe may fetch sources from, comma-separated. |
| `UNIVERSE_GIT_HOME` | none | A folder with git credentials for private repositories, used as git's home. |
| `UNIVERSE_LOGGING` | `true` | Keep the question log; see [History and feedback](#history-and-feedback). |
| `UNIVERSE_ALLOW_ANY_HUB` | `false` | Accept projects from more than one hub. |
| `UNIVERSE_IN_CONTAINER` | detected | Whether universe runs in a container (it then listens on all interfaces inside it). Detected from `/.dockerenv`; set it only if detection is wrong. |

## Models

All agents use `UNIVERSE_MODEL`, written `provider:model`.

| Provider | Example | Credentials |
|---|---|---|
| `anthropic` (default) | `anthropic:claude-sonnet-5-5` | `ANTHROPIC_API_KEY` |
| `openai` | `openai:<model>` | `OPENAI_API_KEY` |
| `openai-compatible` (Ollama, vLLM, ...) | `openai-compatible:<model>` | `UNIVERSE_OPENAI_COMPATIBLE_URL` (e.g. `http://127.0.0.1:11434/v1` for Ollama), and `UNIVERSE_OPENAI_COMPATIBLE_API_KEY` if the server needs one |
| `bedrock`, `google`, `azure` | | Not tested yet. Install `@ai-sdk/amazon-bedrock`, `@ai-sdk/google` or `@ai-sdk/azure`, and set that provider's usual variables. |

Agents rely on tool calling. Small local models may call tools poorly, which shows as answers without verified citations.

Changing the model gives every agent a new version. Conversations already started keep their model.

## Deployment modes

**Local** (the default) is for one person on their own machine. Universe listens on `127.0.0.1` and answers only requests addressed to `127.0.0.1` or `localhost`, and anyone on the machine can publish without a token.

**Shared** is for a team. Set `UNIVERSE_MODE=shared` and `UNIVERSE_PUBLISH_TOKEN`, and put a reverse proxy that signs people in (for example oauth2-proxy) in front of it. Only holders of the token can publish. Normally that's the hub's CI, after changes to the knowledge base are reviewed and merged. Developers set `BIGBANG_UNIVERSE_URL` and `BIGBANG_UNIVERSE_TOKEN` only if they should publish directly.

With Docker, keep the port on `127.0.0.1` and run the proxy on the same server, or add the proxy to the compose file and drop universe's `ports:` so only the proxy can reach it. Set `UNIVERSE_TRUSTED_PROXY` to the proxy's address so universe reads the signed-in user from `X-Forwarded-User`; the hub's CI publishes with the token (`/gravity schedule` prints that workflow). Let `POST /api/knowledge/publications` through the proxy without sign-in (in oauth2-proxy, `--skip-auth-route=POST=^/api/knowledge/publications$`): universe checks the token itself.

**Who can see what.** Universe doesn't decide who may see which project yet. Anyone who can reach an instance can use every agent in it, and through them every knowledge base and, with `UNIVERSE_READ_SOURCES`, the source code. Run **one instance per access boundary**: projects with different audiences get separate instances, each with its own token.

**Where the data goes.** When agents answer, knowledge base and source text goes to the configured model provider. Choose the provider your company allows for that code. A local model keeps everything on your machines.

## Development

```bash
npm test             # vitest
npm run typecheck    # server and web app
```

The code is in `src/`:
- `knowledge/`: publications, the registry of snapshots, and `KnowledgeStore`, the one way agents and the UI read knowledge.
- `agents/`: the agent manager, the template, the tools, the engine that runs an answer, and citation checking.
- `db/`: SQLite tables and migrations.
- `server/`: the HTTP API.

The web app is in `web/`. Tests in `test/` build their publications with bigbang's own `bin/announce.js`, so the CLI and universe can't drift apart. Chat tests use a stand-in model that plays back a script (`test/scripted-model.ts`), so they need no API key and cost nothing.

To measure answer quality with a real model, run the [evaluation](eval/README.md): `npm run eval`. It costs money.
