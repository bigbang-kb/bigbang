// Request checks that protect a universe from callers it shouldn't trust.
import { createHash, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import type { Config } from "../config.js";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * Local mode: only answer requests addressed to this machine by a loopback
 * name. A web page can't then reach the API through DNS rebinding (a hostile
 * domain re-pointed at 127.0.0.1).
 */
export function loopbackHostOnly(config: Config): MiddlewareHandler {
  return async (c, next) => {
    if (config.mode !== "local") return next();
    // The node server builds the request URL from the Host header.
    if (!LOOPBACK_HOSTS.has(new URL(c.req.url).hostname.toLowerCase())) {
      return c.json({ error: "local mode answers only on 127.0.0.1 or localhost" }, 421);
    }
    return next();
  };
}

/**
 * State-changing requests must not come from another site's page. Browsers
 * send Sec-Fetch-Site; non-browser callers (the CLI, CI) don't send it.
 */
export function noCrossSiteWrites(): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method === "GET" || c.req.method === "HEAD") return next();
    const site = c.req.header("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") {
      return c.json({ error: "cross-site requests are refused" }, 403);
    }
    return next();
  };
}

export type PublishAuth = { ok: true; origin: "local" | "token" } | { ok: false; status: 401; error: string };

/**
 * Who may publish knowledge:
 * - shared mode: only holders of UNIVERSE_PUBLISH_TOKEN (normally hub CI).
 * - local mode: anyone on this machine; a token, if sent, must still be right.
 */
export function checkPublishAuth(config: Config, authorization: string | undefined): PublishAuth {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (token !== undefined) {
    if (config.publishToken && tokensEqual(token, config.publishToken)) return { ok: true, origin: "token" };
    if (config.mode === "local" && !config.publishToken) return { ok: true, origin: "local" };
    return { ok: false, status: 401, error: "the publish token is wrong" };
  }
  if (config.mode === "local") return { ok: true, origin: "local" };
  return { ok: false, status: 401, error: "publishing needs a token (set BIGBANG_UNIVERSE_TOKEN)" };
}

/** Compares secrets in constant time, whatever their lengths. */
function tokensEqual(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
