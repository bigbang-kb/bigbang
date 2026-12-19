// Starts universe: `npm run dev` (with the Vite dev server) or `npm start`.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Context } from "hono";
import { ConfigError, configWarnings, loadConfig, type Config } from "./config.js";
import { createUniverse } from "./universe.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, here.endsWith(path.join("dist", "server")) ? "../.." : "..");

function main(): void {
  let config: Config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`universe: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
  for (const warning of configWarnings(config)) console.warn(`universe: warning: ${warning}`);

  const { version } = JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8")) as { version: string };
  const universe = createUniverse(config, { version, prefetchSources: true });
  universe.prefetchSources();

  // The built web app, when there is one (npm run build). In development Vite serves it.
  const webRoot = path.join(packageRoot, "dist", "web");
  if (existsSync(webRoot)) {
    const root = path.relative(process.cwd(), webRoot);
    // Built assets have content hashes in their names; index.html must be revalidated
    // so a new release is picked up without a hard reload.
    const onFound = (file: string, c: Context) => {
      const immutable = file.replaceAll("\\", "/").includes("/assets/");
      c.header("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
    };
    universe.app.use("/*", serveStatic({ root, onFound }));
    universe.app.get("*", serveStatic({ root, path: "index.html", onFound }));
  }

  const server = serve({ fetch: universe.app.fetch, hostname: config.host, port: config.port }, (info) => {
    console.log(`universe ${version} (${config.mode} mode) on http://${info.address}:${info.port}`);
    console.log(`  data: ${config.dataDir}`);
  });

  // Stop taking requests, let answers in progress finish for a few seconds,
  // then close the database and exit (docker stop waits 10 seconds).
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    const exit = () => {
      universe.close();
      process.exit(0);
    };
    server.close(exit);
    setTimeout(exit, 5_000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
