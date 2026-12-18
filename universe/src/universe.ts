// Assembles a universe: database, knowledge, agents and the HTTP API, wired
// together the one way main.ts and the tests both use.
import path from "node:path";
import { AgentManager, agentDefaults } from "./agents/manager.js";
import type { Config } from "./config.js";
import { openDatabase, type Db } from "./db/client.js";
import { EventBus } from "./events.js";
import { KnowledgeRegistry } from "./knowledge/registry.js";
import { SqliteKnowledgeStore } from "./knowledge/store.js";
import { createApp } from "./server/app.js";

export interface Universe {
  db: Db;
  registry: KnowledgeRegistry;
  knowledge: SqliteKnowledgeStore;
  agents: AgentManager;
  app: ReturnType<typeof createApp>;
  close(): void;
}

export interface UniverseOptions {
  version: string;
  /** Defaults to <dataDir>/universe.db; ":memory:" for tests. */
  databaseFile?: string;
  now?: () => Date;
  logError?: (err: unknown) => void;
}

export function createUniverse(config: Config, options: UniverseOptions): Universe {
  const db = openDatabase(options.databaseFile ?? path.join(config.dataDir, "universe.db"));
  const events = new EventBus();
  const now = options.now ?? (() => new Date());
  const registry = new KnowledgeRegistry(db, events, { allowAnyHub: config.allowAnyHub, now });
  const knowledge = new SqliteKnowledgeStore(db);
  const agents = new AgentManager(db, knowledge, agentDefaults(config), now);
  agents.subscribe(events);
  agents.syncAll();

  const app = createApp({
    config,
    version: options.version,
    registry,
    knowledge,
    agents,
    ...(options.logError ? { logError: options.logError } : {}),
  });
  return { db, registry, knowledge, agents, app, close: () => db.$client.close() };
}
