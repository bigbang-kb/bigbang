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
import { SqliteKnowledgeStore } from "./knowledge/store.js";
import { createApp } from "./server/app.js";

export interface Universe {
  db: Db;
  registry: KnowledgeRegistry;
  knowledge: SqliteKnowledgeStore;
  agents: AgentManager;
  conversations: ConversationStore;
  engine: AgentEngine;
  app: ReturnType<typeof createApp>;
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

  const conversations = new ConversationStore(db, { logging: config.logging, now });
  const engine = new AgentEngine({
    agents,
    knowledge,
    conversations,
    resolveModel: options.resolveModel ?? createModelResolver(),
    limits: { maxSteps: config.maxSteps, requestTimeoutMs: config.requestTimeoutMs },
    logError,
  });

  const app = createApp({ config, version: options.version, registry, knowledge, agents, engine, conversations, logError });
  return { db, registry, knowledge, agents, conversations, engine, app, close: () => db.$client.close() };
}
