// Links between knowledge base pages, as the viewer follows them.

export type PageLink = { path: string; section?: string } | null;

/**
 * A link to another knowledge base page ("../components/x.md#how-it-works"),
 * resolved against the current page; null for any other link, or one that
 * leaves the knowledge base.
 */
export function resolvePageLink(from: string, href: string): PageLink {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("/") || href.startsWith("#")) return null;
  const [rawPath, fragment] = href.split("#", 2) as [string, string | undefined];
  if (!rawPath.endsWith(".md")) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  const parts = from.split("/").slice(0, -1);
  for (const segment of decoded.split("/")) {
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (segment !== "." && segment !== "") {
      parts.push(segment);
    }
  }
  return fragment ? { path: parts.join("/"), section: fragment } : { path: parts.join("/") };
}

/**
 * Links in the project skill's text, which bigbang writes relative to
 * <project>/skills/<slug>/SKILL.md (e.g. ../../knowledgebase/overview.md).
 */
export function resolveSkillLink(slug: string, href: string): PageLink {
  const target = resolvePageLink(`skills/${slug}/SKILL.md`, href);
  if (!target?.path.startsWith("knowledgebase/")) return null;
  return { ...target, path: target.path.slice("knowledgebase/".length) };
}
