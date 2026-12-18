# universe

A web app where anyone in a company picks a project's agent from a dropdown and asks it about that project. Each agent answers from the knowledge base [bigbang](../README.md) built for the project.

> **Status: early.** Universe receives what bigbang publishes, creates an agent for every project, and shows each agent's knowledge base. Chat with the agents comes next.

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

## Run it on your machine

Node 22 or later.

```bash
cd universe
npm install
npm run build
npm start              # http://127.0.0.1:4100
```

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
| `UNIVERSE_DATA_DIR` | `./data` | Where the database is kept. |
| `UNIVERSE_MODEL` | `anthropic:claude-opus-5-5` | The model every agent uses, as `provider:model`. |
| `UNIVERSE_EFFORT` | `medium` | How hard agents think: `low` to `max`. |
| `UNIVERSE_READ_SOURCES` | `true` | Whether agents may read the projects' source code. |
| `UNIVERSE_ALLOW_ANY_HUB` | `false` | Accept projects from more than one hub. |

## Deployment modes

**Local** (the default) is for one person on their own machine. Universe listens on `127.0.0.1` and answers only requests addressed to `127.0.0.1` or `localhost`, and anyone on the machine can publish without a token.

**Shared** is for a team. Set `UNIVERSE_MODE=shared` and `UNIVERSE_PUBLISH_TOKEN`, and put a reverse proxy that signs people in (for example oauth2-proxy) in front of it. Only holders of the token can publish. Normally that's the hub's CI, after changes to the knowledge base are reviewed and merged. Developers set `BIGBANG_UNIVERSE_URL` and `BIGBANG_UNIVERSE_TOKEN` only if they should publish directly.

**Who can see what.** Universe doesn't decide who may see which project yet. Anyone who can reach an instance can use every agent in it, and through them every knowledge base and, with `UNIVERSE_READ_SOURCES`, the source code. Run **one instance per access boundary**: projects with different audiences get separate instances, each with its own token.

**Where the data goes.** When agents answer, knowledge base and source text goes to the configured model provider. Choose the provider your company allows for that code. A local model keeps everything on your machines.

## Development

```bash
npm test             # vitest
npm run typecheck    # server and web app
```

The code is in `src/`:
- `knowledge/`: publications, the registry of snapshots, and `KnowledgeStore`, the one way agents and the UI read knowledge.
- `agents/`: the agent manager and the agent template.
- `db/`: SQLite tables and migrations.
- `server/`: the HTTP API.

The web app is in `web/`. Tests in `test/` build their publications with bigbang's own `bin/announce.js`, so the CLI and universe can't drift apart.
