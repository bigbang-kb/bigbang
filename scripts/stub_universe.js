#!/usr/bin/env node
// A stand-in universe for scripts/test_cli.sh. It answers the health check,
// accepts publications and appends each one (headers plus decoded body) as a
// JSON line to the log file, so the test can inspect what the CLI sent.
//
// Usage: node scripts/stub_universe.js <port-file> <log-file> [token]
//   Listens on a free port on 127.0.0.1 and writes the port to <port-file>.
//   With a token, publications without "Authorization: Bearer <token>" get 401.
"use strict";

const fs = require("fs");
const http = require("http");
const zlib = require("zlib");

const [portFile, logFile, token] = process.argv.slice(2);
if (!portFile || !logFile) {
  console.error("usage: stub_universe.js <port-file> <log-file> [token]");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  if (req.method === "GET" && req.url === "/api/health") {
    return reply(200, { service: "bigbang-universe", version: "stub", mode: "local" });
  }
  if (req.method !== "POST" || req.url !== "/api/knowledge/publications") {
    return reply(404, { error: "not found" });
  }

  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    if (token && req.headers.authorization !== `Bearer ${token}`) {
      return reply(401, { error: "unauthorized" });
    }
    let raw = Buffer.concat(chunks);
    if (req.headers["content-encoding"] === "gzip") raw = zlib.gunzipSync(raw);
    const body = JSON.parse(raw.toString("utf8"));
    fs.appendFileSync(logFile, `${JSON.stringify({ headers: req.headers, body })}\n`);

    const withdraw = body.action === "withdraw";
    reply(withdraw ? 200 : 201, {
      status: withdraw ? "withdrawn" : "created",
      project: body.project.slug,
      agent: { id: `ag_${body.project.slug}`, status: withdraw ? "archived" : "active", version: 1 },
    });
  });
});

server.listen(0, "127.0.0.1", () => {
  fs.writeFileSync(portFile, String(server.address().port));
});
