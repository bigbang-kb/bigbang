// POST /api/knowledge/publications: where bigbang publishes (npx bigbang-kb announce).
import { gunzipSync } from "node:zlib";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AgentManager } from "../../agents/manager.js";
import type { Config } from "../../config.js";
import { LIMITS, validatePublication } from "../../knowledge/publication.js";
import { HubMismatchError, UnknownProjectError, type KnowledgeRegistry } from "../../knowledge/registry.js";
import { checkPublishAuth } from "../guards.js";

export interface PublicationDeps {
  config: Config;
  registry: KnowledgeRegistry;
  agents: AgentManager;
}

export function publicationRoutes({ config, registry, agents }: PublicationDeps): Hono {
  const app = new Hono();

  app.post(
    "/",
    bodyLimit({
      maxSize: LIMITS.bundleBytes,
      onError: (c) => c.json({ error: `the publication is larger than ${LIMITS.bundleBytes} bytes` }, 413),
    }),
    async (c) => {
      const auth = checkPublishAuth(config, c.req.header("authorization"));
      if (!auth.ok) return c.json({ error: auth.error }, auth.status);

      if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
        return c.json({ error: "send the publication as application/json" }, 415);
      }

      let json: string;
      try {
        const raw = Buffer.from(await c.req.arrayBuffer());
        const encoding = (c.req.header("content-encoding") ?? "identity").toLowerCase();
        if (encoding === "gzip") json = gunzipSync(raw, { maxOutputLength: LIMITS.bundleBytes }).toString("utf8");
        else if (encoding === "identity") json = raw.toString("utf8");
        else return c.json({ error: `unsupported content-encoding "${encoding}"` }, 415);
      } catch {
        return c.json({ error: `the publication isn't valid gzip, or unpacks to more than ${LIMITS.bundleBytes} bytes` }, 400);
      }

      let input: unknown;
      try {
        input = JSON.parse(json);
      } catch {
        return c.json({ error: "the publication isn't valid JSON" }, 400);
      }

      const result = validatePublication(input);
      if (!result.ok) return c.json({ error: "invalid publication", details: result.errors.slice(0, 50) }, 400);
      const publication = result.publication;
      const slug = publication.project.slug;

      try {
        if (publication.action === "withdraw") {
          registry.withdraw(publication);
          return c.json({ status: "withdrawn", project: slug, agent: agentSummary(agents, slug) });
        }
        const published = registry.publish(publication, auth.origin);
        return c.json(
          { status: published.status, project: slug, agent: agentSummary(agents, slug) },
          published.status === "created" ? 201 : 200,
        );
      } catch (err) {
        if (err instanceof HubMismatchError) return c.json({ error: err.message }, 409);
        if (err instanceof UnknownProjectError) return c.json({ error: err.message }, 404);
        throw err;
      }
    },
  );

  return app;
}

function agentSummary(agents: AgentManager, slug: string) {
  const agent = agents.forProject(slug);
  return agent ? { id: agent.id, status: agent.status, version: agent.current.version } : null;
}
