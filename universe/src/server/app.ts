// The HTTP API. Everything it needs is passed in, so tests build it the same
// way main.ts does, against an in-memory database.
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { ConversationStore } from "../agents/conversations.js";
import type { AgentEngine } from "../agents/engine.js";
import type { AgentManager } from "../agents/manager.js";
import type { Config } from "../config.js";
import type { KnowledgeRegistry } from "../knowledge/registry.js";
import type { KnowledgeStore } from "../knowledge/store.js";
import type { HealthDto } from "../shared/api.js";
import { loopbackHostOnly, noCrossSiteWrites } from "./guards.js";
import { agentRoutes } from "./routes/agents.js";
import { chatRoutes, conversationRoutes, feedbackRoutes } from "./routes/chat.js";
import { exportRoutes } from "./routes/export.js";
import { publicationRoutes } from "./routes/publications.js";

export interface AppDeps {
  config: Config;
  version: string;
  registry: KnowledgeRegistry;
  knowledge: KnowledgeStore;
  agents: AgentManager;
  engine: AgentEngine;
  conversations: ConversationStore;
  /** Logs unexpected errors; defaults to console.error. */
  logError?: (err: unknown) => void;
}

export function createApp(deps: AppDeps): Hono {
  const { config, version } = deps;
  const logError = deps.logError ?? ((err) => console.error(err));
  const app = new Hono();

  app.use("*", loopbackHostOnly(config));
  app.use("*", secureHeaders());
  app.use("/api/*", noCrossSiteWrites());

  app.get("/api/health", (c) => {
    const body: HealthDto = { service: "bigbang-universe", version, mode: config.mode };
    return c.json(body);
  });
  app.route("/api/knowledge/publications", publicationRoutes(deps));
  app.route("/api/agents", agentRoutes(deps));
  app.route("/api/chat", chatRoutes(deps));
  app.route("/api/conversations", conversationRoutes(deps));
  app.route("/api/feedback", feedbackRoutes(deps));
  app.route("/api/export", exportRoutes(deps));

  app.notFound((c) => c.json({ error: "not found" }, 404));
  app.onError((err, c) => {
    logError(err);
    return c.json({ error: "internal error" }, 500);
  });
  return app;
}
