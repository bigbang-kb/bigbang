// Universe configuration, read once from the environment at startup.
//
// Two modes:
// - local (default): for one person on their own machine. Listens on
//   127.0.0.1, and publications need no token. Docker: compose publishes the
//   port on 127.0.0.1 only. The caller's IP can't be used to decide this,
//   because requests reach a container from the bridge network, not loopback.
// - shared: for a team. A publish token is required, and a reverse proxy in
//   front authenticates people.
import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const bool = z
  .enum(["true", "false", "1", "0", "yes", "no"])
  .transform((v) => v === "true" || v === "1" || v === "yes");

const list = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean));

const EnvSchema = z.object({
  UNIVERSE_MODE: z.enum(["local", "shared"]).default("local"),
  UNIVERSE_HOST: z.string().optional(),
  UNIVERSE_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  UNIVERSE_PUBLISH_TOKEN: z.string().min(16, "UNIVERSE_PUBLISH_TOKEN must be at least 16 characters").optional(),
  UNIVERSE_TRUSTED_PROXY: list.optional(),
  UNIVERSE_MODEL: z
    .string()
    .regex(/^[a-z][a-z0-9-]*:.+$/, "UNIVERSE_MODEL must look like provider:model, e.g. anthropic:claude-sonnet-5-5")
    .default("anthropic:claude-sonnet-5-5"),
  UNIVERSE_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  UNIVERSE_MAX_STEPS: z.coerce.number().int().min(1).max(50).default(12),
  UNIVERSE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(120_000),
  UNIVERSE_TOOL_TIMEOUT_MS: z.coerce.number().int().min(100).default(15_000),
  UNIVERSE_READ_SOURCES: bool.default(true),
  UNIVERSE_GIT_ALLOWED_HOSTS: list.optional(),
  UNIVERSE_GIT_HOME: z.string().min(1).optional(),
  UNIVERSE_LOGGING: bool.default(true),
  UNIVERSE_DATA_DIR: z.string().default("./data"),
  UNIVERSE_ALLOW_ANY_HUB: bool.default(false),
  UNIVERSE_SNAPSHOT_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  UNIVERSE_IN_CONTAINER: bool.optional(),
});

export interface Config {
  mode: "local" | "shared";
  host: string;
  port: number;
  publishToken: string | null;
  trustedProxies: string[];
  model: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  maxSteps: number;
  requestTimeoutMs: number;
  toolTimeoutMs: number;
  readSources: boolean;
  gitAllowedHosts: string[] | null;
  /** HOME for git: a mounted folder with credentials for private repos. */
  gitHome: string | null;
  logging: boolean;
  dataDir: string;
  allowAnyHub: boolean;
  snapshotRetentionDays: number;
  inContainer: boolean;
}

export class ConfigError extends Error {}

/** Parses and checks the environment. Throws ConfigError with every problem found. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new ConfigError(`invalid configuration:\n  ${problems.join("\n  ")}`);
  }
  const e = parsed.data;
  const inContainer = e.UNIVERSE_IN_CONTAINER ?? existsSync("/.dockerenv");

  if (e.UNIVERSE_MODE === "shared" && !e.UNIVERSE_PUBLISH_TOKEN) {
    throw new ConfigError("shared mode needs UNIVERSE_PUBLISH_TOKEN (hub CI sends it when publishing)");
  }

  return {
    mode: e.UNIVERSE_MODE,
    // Inside a container the server must listen on all interfaces; compose
    // decides who can reach the published port.
    host: e.UNIVERSE_HOST ?? (inContainer ? "0.0.0.0" : "127.0.0.1"),
    port: e.UNIVERSE_PORT,
    publishToken: e.UNIVERSE_PUBLISH_TOKEN ?? null,
    trustedProxies: e.UNIVERSE_TRUSTED_PROXY ?? [],
    model: e.UNIVERSE_MODEL,
    effort: e.UNIVERSE_EFFORT,
    maxSteps: e.UNIVERSE_MAX_STEPS,
    requestTimeoutMs: e.UNIVERSE_REQUEST_TIMEOUT_MS,
    toolTimeoutMs: e.UNIVERSE_TOOL_TIMEOUT_MS,
    readSources: e.UNIVERSE_READ_SOURCES,
    gitAllowedHosts: e.UNIVERSE_GIT_ALLOWED_HOSTS ?? null,
    gitHome: e.UNIVERSE_GIT_HOME ? path.resolve(e.UNIVERSE_GIT_HOME) : null,
    logging: e.UNIVERSE_LOGGING,
    dataDir: path.resolve(e.UNIVERSE_DATA_DIR),
    allowAnyHub: e.UNIVERSE_ALLOW_ANY_HUB,
    snapshotRetentionDays: e.UNIVERSE_SNAPSHOT_RETENTION_DAYS,
    inContainer,
  };
}

/** Warnings worth printing at startup; they don't stop the server. */
export function configWarnings(config: Config): string[] {
  const warnings: string[] = [];
  const loopback = ["127.0.0.1", "::1", "localhost"].includes(config.host);
  if (config.mode === "local" && !loopback && !config.inContainer) {
    warnings.push(
      `local mode is listening on ${config.host}: anyone who can reach it can publish and chat. ` +
        "Use UNIVERSE_MODE=shared for a team.",
    );
  }
  if (config.mode === "shared" && config.trustedProxies.length === 0) {
    warnings.push("shared mode without UNIVERSE_TRUSTED_PROXY: put an authenticating reverse proxy in front.");
  }
  return warnings;
}
