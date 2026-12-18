import Database from "better-sqlite3";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { ConfigError, configWarnings, loadConfig } from "../src/config.js";
import { migrate, openDatabase } from "../src/db/client.js";
import { MIGRATIONS } from "../src/db/migrations.js";
import { ALL_TABLES } from "../src/db/schema.js";

describe("database", () => {
  it("migrates a new database to the latest version, and is safe to run again", () => {
    const db = openDatabase(":memory:");
    expect(db.$client.pragma("user_version", { simple: true })).toBe(MIGRATIONS.length);
    migrate(db.$client);
    expect(db.$client.pragma("user_version", { simple: true })).toBe(MIGRATIONS.length);
    db.$client.close();
  });

  it("refuses a database from a newer universe", () => {
    const sqlite = new Database(":memory:");
    sqlite.pragma(`user_version = ${MIGRATIONS.length + 1}`);
    expect(() => migrate(sqlite)).toThrow(/newer than this universe/);
    sqlite.close();
  });

  it("has the same tables and columns as the Drizzle schema", () => {
    const db = openDatabase(":memory:");
    for (const table of Object.values(ALL_TABLES)) {
      const { name, columns } = getTableConfig(table);
      const actual = (db.$client.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).map((c) => c.name);
      expect(actual.sort(), name).toEqual(columns.map((c) => c.name).sort());
    }
    db.$client.close();
  });
});

describe("config", () => {
  it("defaults to local mode on loopback, port 4100, Claude Opus 5.5", () => {
    const config = loadConfig({ UNIVERSE_IN_CONTAINER: "false" });
    expect(config).toMatchObject({ mode: "local", host: "127.0.0.1", port: 4100, model: "anthropic:claude-sonnet-5-5", readSources: true });
  });

  it("listens on every interface inside a container", () => {
    expect(loadConfig({ UNIVERSE_IN_CONTAINER: "true" }).host).toBe("0.0.0.0");
  });

  it("requires a publish token in shared mode", () => {
    expect(() => loadConfig({ UNIVERSE_MODE: "shared" })).toThrow(ConfigError);
  });

  it("rejects a short token and a model without a provider", () => {
    expect(() => loadConfig({ UNIVERSE_PUBLISH_TOKEN: "short" })).toThrow(/at least 16/);
    expect(() => loadConfig({ UNIVERSE_MODEL: "claude-sonnet-5-5" })).toThrow(/provider:model/);
  });

  it("warns about local mode on a public interface, and shared mode without a proxy", () => {
    expect(configWarnings(loadConfig({ UNIVERSE_HOST: "0.0.0.0", UNIVERSE_IN_CONTAINER: "false" }))).toHaveLength(1);
    const shared = loadConfig({ UNIVERSE_MODE: "shared", UNIVERSE_PUBLISH_TOKEN: "x".repeat(16), UNIVERSE_IN_CONTAINER: "false" });
    expect(configWarnings(shared)).toHaveLength(1);
  });
});
