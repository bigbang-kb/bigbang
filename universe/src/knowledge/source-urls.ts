// Links to a source file on its git host, at the pinned revision and lines,
// so a citation opens exactly the code the agent read.

/** Turns a clone URL into the repo's web address, without credentials. Null for unknown forms. */
export function repoWebUrl(from: string): URL | null {
  let url: URL;
  const scp = from.match(/^([A-Za-z0-9._-]+@)?([A-Za-z0-9.-]+):(?!\/\/)(.+)$/);
  try {
    url = scp ? new URL(`https://${scp[2]}/${scp[3]}`) : new URL(from);
  } catch {
    return null;
  }
  if (url.protocol === "ssh:" || url.protocol === "git:") url = new URL(`https://${url.hostname}${url.pathname}`);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  // Azure DevOps SSH paths start with v3/<org>/<project>/<repo>.
  if (url.hostname === "ssh.dev.azure.com") {
    const [, , org, project, repo] = url.pathname.split("/");
    if (!org || !project || !repo) return null;
    url = new URL(`https://dev.azure.com/${org}/${project}/_git/${repo}`);
  }
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\.git$/, "");
  return url;
}

/**
 * The web page for `path` at `revision`, scrolled to the lines, on GitHub,
 * GitLab, Bitbucket or Azure DevOps. Null for other hosts.
 */
export function sourceFileUrl(
  from: string | null,
  revision: string | null,
  path: string,
  lines: { start: number | null; end: number | null } = { start: null, end: null },
): string | null {
  if (!from || !revision || !/^[0-9a-f]{7,64}$/i.test(revision)) return null;
  const repo = repoWebUrl(from);
  if (!repo) return null;
  const base = repo.toString().replace(/\/+$/, "");
  const file = path.split("/").map(encodeURIComponent).join("/");
  const { start, end } = lines;
  const host = repo.hostname.toLowerCase();

  if (host === "github.com" || host.startsWith("github.")) {
    return `${base}/blob/${revision}/${file}${start ? `#L${start}${end && end !== start ? `-L${end}` : ""}` : ""}`;
  }
  if (host === "gitlab.com" || host.startsWith("gitlab.")) {
    return `${base}/-/blob/${revision}/${file}${start ? `#L${start}${end && end !== start ? `-${end}` : ""}` : ""}`;
  }
  if (host === "bitbucket.org") {
    return `${base}/src/${revision}/${file}${start ? `#lines-${start}${end && end !== start ? `:${end}` : ""}` : ""}`;
  }
  if (host === "dev.azure.com" || host.endsWith(".visualstudio.com")) {
    const u = new URL(base);
    u.searchParams.set("path", `/${path}`);
    u.searchParams.set("version", `GC${revision}`);
    if (start) {
      u.searchParams.set("line", String(start));
      u.searchParams.set("lineEnd", String(end ?? start));
      u.searchParams.set("lineStartColumn", "1");
      u.searchParams.set("lineEndColumn", "1");
    }
    return u.toString();
  }
  return null;
}
