// The agent's knowledge base: the page list, and the page being read.
import { useEffect, useMemo, useRef, useState } from "react";
import type { PageInfoDto } from "../../../src/shared/api";
import { api } from "../api";
import { usePolling } from "../usePolling";
import { Markdown } from "./Markdown";

const KIND_ORDER = ["index", "overview", "architecture", "component", "api", "data"];

interface Props {
  agentId: string;
  /** The page to show, or null for the index. */
  open: { path: string; section?: string } | null;
  onOpenPage: (path: string, section?: string) => void;
}

export function KnowledgeBase({ agentId, open, onOpenPage }: Props) {
  const pages = usePolling(`pages:${agentId}`, (signal) => api.pages(agentId, signal), 30_000);
  const path = open?.path ?? "index.md";

  return (
    <div className="flex min-h-0 flex-1">
      <nav className="w-64 shrink-0 overflow-y-auto border-r border-zinc-200 py-3 text-sm" aria-label="Pages">
        {pages.error && <p className="px-4 text-red-700">Couldn't load the pages.</p>}
        {pages.data && <PageList pages={pages.data.pages} current={path} onOpenPage={onOpenPage} />}
      </nav>
      <PageView agentId={agentId} path={path} section={open?.section} onOpenPage={onOpenPage} />
    </div>
  );
}

function PageList({ pages, current, onOpenPage }: { pages: PageInfoDto[]; current: string; onOpenPage: Props["onOpenPage"] }) {
  const groups = useMemo(() => groupPages(pages), [pages]);
  return (
    <>
      {groups.map(([group, items]) => (
        <div key={group} className="mb-3">
          {group && <h3 className="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">{group}</h3>}
          <ul>
            {items.map((p) => (
              <li key={p.path}>
                <button
                  type="button"
                  onClick={() => onOpenPage(p.path)}
                  title={p.summary}
                  aria-current={p.path === current ? "page" : undefined}
                  className={`block w-full truncate px-4 py-1 text-left hover:bg-zinc-100 ${
                    p.path === current ? "bg-indigo-50 font-medium text-indigo-800" : "text-zinc-700"
                  }`}
                >
                  {p.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

export function PageView({
  agentId,
  path,
  section,
  onOpenPage,
  compact = false,
}: {
  agentId: string;
  path: string;
  section: string | undefined;
  onOpenPage: Props["onOpenPage"];
  /** Narrower padding, for the side panel. */
  compact?: boolean;
}) {
  const page = usePolling(`page:${agentId}:${path}`, (signal) => api.page(agentId, path, signal), 60_000);
  const scroller = useRef<HTMLDivElement>(null);
  const [lastScrolled, setLastScrolled] = useState<string | null>(null);

  // On opening a page: to its section if the link named one, else to the top.
  useEffect(() => {
    const target = `${path}#${section ?? ""}`;
    if (!page.data || lastScrolled === target) return;
    setLastScrolled(target);
    const heading = section ? findHeading(scroller.current, page.data.sections, section) : null;
    if (heading) heading.scrollIntoView({ block: "start" });
    else scroller.current?.scrollTo({ top: 0 });
  }, [page.data, path, section, lastScrolled]);

  return (
    <div ref={scroller} className={`min-w-0 flex-1 overflow-y-auto ${compact ? "px-6 py-5" : "px-10 py-8"}`}>
      {page.error && <p className="text-red-700">This page isn't in the knowledge base.</p>}
      {page.data && (
        <article className="mx-auto max-w-3xl">
          <p className="mb-4 font-mono text-xs text-zinc-400">{page.data.path}</p>
          <Markdown text={page.data.text} pagePath={page.data.path} onOpenPage={onOpenPage} />
        </article>
      )}
    </div>
  );
}

function findHeading(root: HTMLElement | null, sections: { slug: string; heading: string }[], section: string) {
  const wanted = sections.find((s) => s.slug === section.toLowerCase());
  if (!root || !wanted) return null;
  return Array.from(root.querySelectorAll("h2")).find((h) => h.textContent?.trim() === wanted.heading) ?? null;
}

/** Pages grouped by folder, top-level pages first in a sensible order. */
function groupPages(pages: PageInfoDto[]): [string, PageInfoDto[]][] {
  const groups = new Map<string, PageInfoDto[]>();
  for (const page of pages) {
    const folder = page.path.includes("/") ? page.path.split("/")[0]! : "";
    groups.set(folder, [...(groups.get(folder) ?? []), page]);
  }
  const rank = (p: PageInfoDto) => {
    const i = KIND_ORDER.indexOf(p.kind);
    return i === -1 ? KIND_ORDER.length : i;
  };
  for (const items of groups.values()) items.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
  return [...groups.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
}
