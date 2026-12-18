// Assembles a universe: database, knowledge, agents and the HTTP API, wired
// together the one way main.ts and the tests both use.
import path from "node:path";
import { ConversationStore } from "./agents/conversations.js";
import { AgentEngine } from "./agents/engine.js";
import { AgentManager, agentDefaults } from "./agents/manager.js";
import { createModelResolver, type ModelResolver } from "./agents/model.js";
import type { Config } from "./config.js";
import { openDatabase, type Db } from "./db/client.js";
import { EventBus } from "./events.js";
import { KnowledgeRegistry } from "./knowledge/registry.js";
import { SourceReader, sourcesOf } from "./knowledge/sources.js";
import { SqliteKnowledgeStore } from "./knowledge/store.js";
import { createApp } from "./server/app.js";

export interface Universe {
  db: Db;
  registry: KnowledgeRegistry;
  knowledge: SqliteKnowledgeStore;
  agents: AgentManager;
  conversations: ConversationStore;
  engine: AgentEngine;
  /** Null when agents may not read source code (UNIVERSE_READ_SOURCES=false). */
  sources: SourceReader | null;
  app: ReturnType<typeof createApp>;
  /** Starts fetching every active project's sources in the background (main.ts, at startup). */
  prefetchSources(): void;
  close(): void;
}

export interface UniverseOptions {
  version: string;
  /** Defaults to <dataDir>/universe.db; ":memory:" for tests. */
  databaseFile?: string;
  now?: () => Date;
  logError?: (err: unknown) => void;
  /** Defaults to the real providers; tests pass a stand-in model. */
  resolveModel?: ModelResolver;
  /** Defaults to a reader over <dataDir>/sources when UNIVERSE_READ_SOURCES is on; tests pass their own or null. */
  sources?: SourceReader | null;
  /** Fetch a project's sources in the background whenever it's published (main.ts; tests leave it off). */
  prefetchSources?: boolean;
}

export function createUniverse(config: Config, options: UniverseOptions): Universe {
  const db = openDatabase(options.databaseFile ?? path.join(config.dataDir, "universe.db"));
  const events = new EventBus();
  const now = options.now ?? (() => new Date());
  const logError = options.logError ?? ((err: unknown) => console.error(err));
  const registry = new KnowledgeRegistry(db, events, { allowAnyHub: config.allowAnyHub, now });
  const knowledge = new SqliteKnowledgeStore(db);
  const agents = new AgentManager(db, knowledge, agentDefaults(config), now);
  agents.subscribe(events);
  agents.syncAll();

  const sources =
    options.sources !== undefined
      ? options.sources
      : config.readSources
        ? new SourceReader({
            cacheDir: path.join(config.dataDir, "sources"),
            gitHome: config.gitHome,
            allowedHosts: config.gitAllowedHosts,
            logError,
          })
        : null;
  const prefetch = (slug: string) => {
    const kb = knowledge.open(slug);
    if (sources && kb) for (const source of sourcesOf(kb.context())) sources.prefetch(source);
  };
  if (options.prefetchSources) events.on("knowledgeAvailable", ({ slug }) => prefetch(slug));

  const conversations = new ConversationStore(db, { logging: config.logging, now });
  const engine = new AgentEngine({
    agents,
    knowledge,
    conversations,
    resolveModel: options.resolveModel ?? createModelResolver(),
    sources,
    limits: { maxSteps: config.maxSteps, requestTimeoutMs: config.requestTimeoutMs },
    logError,
  });

  const app = createApp({ config, version: options.version, registry, knowledge, agents, engine, conversations, logError });
  return {
    db,
    registry,
    knowledge,
    agents,
    conversations,
    engine,
    sources,
    app,
    prefetchSources: () => {
      for (const p of knowledge.listProjects()) if (p.status === "active") prefetch(p.slug);
    },
    close: () => db.$client.close(),
  };
}
