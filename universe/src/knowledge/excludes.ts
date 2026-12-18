// Which source files an agent may never read. The built-in list mirrors
// "Built-in excludes" in skills/bigbang/references/safety.md: keep them in
// step. A T0 can add to it (safety.exclude, a source's own exclude), never
// remove from it.

/** Globs never read, in any source. */
export const BUILT_IN_EXCLUDES: readonly string[] = [
  // Secrets
  "**/.env",
  "**/.env.*",
  "**/*.pem",
  "**/*.key",
  "**/*.p12",
  "**/*.pfx",
  "**/*.jks",
  "**/*.keystore",
  "**/id_rsa*",
  "**/id_ed25519*",
  "**/secrets/**",
  "**/.secrets/**",
  "**/*secret*.y*ml",
  "**/credentials*",
  "**/.npmrc",
  "**/.pypirc",
  "**/.netrc",
  // Tooling, dependencies and build output
  "**/.git/**",
  "**/node_modules/**",
  "**/vendor/**",
  "**/.venv/**",
  "**/venv/**",
  "**/__pycache__/**",
  "**/dist/**",
  "**/build/**",
  "**/target/**",
  "**/out/**",
  "**/.next/**",
  "**/coverage/**",
  "**/*.min.js",
  "**/*.map",
  "**/*.lock",
  "**/package-lock.json",
  "**/yarn.lock",
  "**/pnpm-lock.yaml",
  // Binary files: images, archives, compiled artifacts, databases
  "**/*.{png,jpg,jpeg,gif,bmp,ico,webp,tif,tiff,psd}",
  "**/*.{zip,tar,gz,tgz,bz2,xz,7z,rar,jar,war,ear}",
  "**/*.{exe,dll,so,dylib,o,a,class,pyc,wasm,bin}",
  "**/*.{db,sqlite,sqlite3}",
];

/** Example env files are meant to be read: they document settings without values. */
const ALLOWED_ENV_EXAMPLES = /(^|\/)\.env\.(example|sample|template)$/;

export class Excludes {
  private readonly patterns: { glob: string; re: RegExp }[];

  constructor(extra: readonly string[] = []) {
    this.patterns = [...BUILT_IN_EXCLUDES, ...extra].map((glob) => ({ glob, re: globToRegExp(glob) }));
  }

  /** The glob that excludes `path` (relative, with forward slashes), or null if it may be read. */
  match(path: string): string | null {
    if (ALLOWED_ENV_EXAMPLES.test(path)) return null;
    return this.patterns.find((p) => p.re.test(path))?.glob ?? null;
  }
}

/**
 * A glob as a regular expression over a whole relative path.
 * - `**` spans folders, `*` and `?` stay inside one, `{a,b}` is a choice.
 * - A glob without a slash matches a file or folder name anywhere, like a
 *   .gitignore line; a trailing slash means the folder and everything in it.
 */
export function globToRegExp(glob: string): RegExp {
  let g = glob.trim().replace(/^\.\//, "");
  // Like .gitignore: only a slash before the end anchors a glob to the top.
  if (!g.replace(/\/$/, "").includes("/")) g = `**/${g}`;
  if (g.endsWith("/")) g = `${g}**`;
  if (g.startsWith("/")) g = g.slice(1);

  let re = "";
  for (let i = 0; i < g.length; i++) {
    const ch = g[i]!;
    if (ch === "*" && g[i + 1] === "*") {
      const slashAfter = g[i + 2] === "/";
      re += slashAfter ? "(?:.*/)?" : ".*";
      i += slashAfter ? 2 : 1;
    } else if (ch === "*") {
      re += "[^/]*";
    } else if (ch === "?") {
      re += "[^/]";
    } else if (ch === "{") {
      const end = g.indexOf("}", i);
      if (end === -1) {
        re += "\\{";
        continue;
      }
      re += `(?:${g.slice(i + 1, end).split(",").map(escape).join("|")})`;
      i = end;
    } else {
      re += escape(ch);
    }
  }
  // A folder pattern also excludes what's inside it.
  return new RegExp(`^${re}(?:/.*)?$`, "i");
}

function escape(s: string): string {
  return s.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}
