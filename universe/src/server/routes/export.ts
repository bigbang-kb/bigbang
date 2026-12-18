// GET /api/export/questions?from=…&to=…: the question log as NDJSON, one
// answer per line, for reviewing answers and building evaluation sets.
//
// Shared mode: only holders of the publish token (there are no admin roles
// yet). Off when UNIVERSE_LOGGING=false.
import { Hono } from "hono";
import { stream } from "hono/streaming";
import { z } from "zod";
import type { ConversationStore } from "../../agents/conversations.js";
import type { Config } from "../../config.js";
import { checkPublishAuth } from "../guards.js";

const Range = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

export function exportRoutes({ config, conversations }: { config: Config; conversations: ConversationStore }): Hono {
  const app = new Hono();

  app.get("/questions", (c) => {
    if (!conversations.logging) return c.json({ error: "the question log is off (UNIVERSE_LOGGING=false)" }, 404);
    const auth = checkPublishAuth(config, c.req.header("authorization"));
    if (!auth.ok) return c.json({ error: "exporting needs the publish token" }, 401);

    const range = Range.safeParse({ from: c.req.query("from"), to: c.req.query("to") });
    if (!range.success) return c.json({ error: "from and to must be ISO times, e.g. 2026-12-01T00:00:00Z" }, 400);
    const iso = (t: string | undefined) => (t ? new Date(t).toISOString() : undefined);

    c.header("content-type", "application/x-ndjson; charset=utf-8");
    c.header("content-disposition", 'attachment; filename="questions.ndjson"');
    return stream(c, async (out) => {
      for (const run of conversations.exportRuns({ from: iso(range.data.from), to: iso(range.data.to) })) {
        await out.write(`${JSON.stringify(run)}\n`);
      }
    });
  });

  return app;
}
