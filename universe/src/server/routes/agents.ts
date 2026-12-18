// The agents people can pick, and the knowledge base each one answers from.
import { Hono } from "hono";
import type { Agent, AgentManager } from "../../agents/manager.js";
import { pagePathProblem } from "../../knowledge/publication.js";
import type { KnowledgeStore } from "../../knowledge/store.js";
import type { AgentDetailDto, AgentListDto, AgentSummaryDto, PageDto, PageListDto } from "../../shared/api.js";

export interface AgentRouteDeps {
  agents: AgentManager;
  knowledge: KnowledgeStore;
}

export function agentRoutes({ agents, knowledge }: AgentRouteDeps): Hono {
  const app = new Hono();

  app.get("/", (c) => {
    const body: AgentListDto = { agents: agents.list().map(summary) };
    return c.json(body);
  });

  app.get("/:id", (c) => {
    const agent = agents.get(c.req.param("id"));
    const kb = agent && knowledge.open(agent.projectSlug);
    if (!agent || !kb) return c.json({ error: "no such agent" }, 404);
    const context = kb.context();
    const body: AgentDetailDto = {
      ...summary(agent),
      model: agent.current.model,
      about: context.about,
      starterQuestions: context.starterQuestions,
      freshness: context.freshness,
    };
    return c.json(body);
  });

  app.get("/:id/pages", (c) => {
    const agent = agents.get(c.req.param("id"));
    const kb = agent && knowledge.open(agent.projectSlug);
    if (!kb) return c.json({ error: "no such agent" }, 404);
    const body: PageListDto = { pages: kb.listPages() };
    return c.json(body);
  });

  // /api/agents/:id/pages/components/checkout.md?section=how-it-works
  app.get("/:id/pages/:path{.+}", (c) => {
    const agent = agents.get(c.req.param("id"));
    const kb = agent && knowledge.open(agent.projectSlug);
    if (!kb) return c.json({ error: "no such agent" }, 404);
    const path = c.req.param("path");
    if (pagePathProblem(path)) return c.json({ error: "no such page" }, 404);
    const page = kb.readPage(path, c.req.query("section") || undefined);
    if (!page) return c.json({ error: "no such page" }, 404);
    const body: PageDto = page;
    return c.json(body);
  });

  return app;
}

function summary(agent: Agent): AgentSummaryDto {
  return {
    id: agent.id,
    project: agent.projectSlug,
    name: agent.name,
    description: agent.description,
    status: agent.status,
    version: agent.current.version,
  };
}
