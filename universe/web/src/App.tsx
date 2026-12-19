import { useCallback, useEffect, useState } from "react";
import type { AgentSummaryDto } from "../../src/shared/api";
import { api } from "./api";
import { Freshness } from "./components/Freshness";
import { KnowledgeBase } from "./components/KnowledgeBase";
import { Chat } from "./components/Chat";
import { usePolling } from "./usePolling";

type View = "agent" | "kb";

interface Location {
  agent: string | null;
  view: View;
  page: string | null;
  section: string | null;
}

// The location lives in the URL hash (#agent=ag_x&view=kb&page=overview.md),
// so a page of the knowledge base can be linked and survives a reload.
function readLocation(): Location {
  const params = new URLSearchParams(window.location.hash.slice(1));
  return {
    agent: params.get("agent"),
    view: params.get("view") === "kb" ? "kb" : "agent",
    page: params.get("page"),
    section: params.get("section"),
  };
}

function writeLocation(loc: Location): void {
  const params = new URLSearchParams();
  if (loc.agent) params.set("agent", loc.agent);
  if (loc.view !== "agent") params.set("view", loc.view);
  if (loc.page) params.set("page", loc.page);
  if (loc.section) params.set("section", loc.section);
  const hash = `#${params.toString()}`;
  if (window.location.hash !== hash) window.history.pushState(null, "", hash);
}

function useLocation(): [Location, (next: Partial<Location>) => void] {
  const [loc, setLoc] = useState(readLocation);
  useEffect(() => {
    const onPop = () => setLoc(readLocation());
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onPop);
    };
  }, []);
  const navigate = useCallback((next: Partial<Location>) => {
    setLoc((current) => {
      const updated = { ...current, ...next };
      writeLocation(updated);
      return updated;
    });
  }, []);
  return [loc, navigate];
}

export function App() {
  const [loc, navigate] = useLocation();
  // New agents appear on their own: bigbang publishes, universe creates the agent.
  const agents = usePolling("agents", (signal) => api.agents(signal), 5_000);
  const list = agents.data?.agents ?? [];
  const selected = list.find((a) => a.id === loc.agent) ?? list[0] ?? null;

  return (
    <div className="flex h-screen flex-col bg-white text-zinc-900">
      <header className="flex items-center gap-4 border-b border-zinc-200 px-5 py-3">
        <span className="text-lg font-semibold tracking-tight">universe</span>
        {list.length > 0 && (
          <AgentPicker
            agents={list}
            selected={selected}
            onSelect={(id) => navigate({ agent: id, view: "agent", page: null, section: null })}
          />
        )}
      </header>

      {agents.error && !agents.data && (
        <Message title="Can't reach universe">Is the server running? This page retries on its own.</Message>
      )}
      {agents.data && list.length === 0 && (
        <Message title="No agents yet">
          Run <code className="rounded bg-zinc-100 px-1">/bigbang &lt;project&gt;</code> in a bigbang hub on this machine.
          When it finishes, the project's agent appears here on its own.
        </Message>
      )}
      {selected && (
        <AgentWorkspace
          key={selected.id}
          agent={selected}
          view={loc.view}
          page={loc.page ? { path: loc.page, ...(loc.section ? { section: loc.section } : {}) } : null}
          onView={(view) => navigate({ agent: selected.id, view, page: null, section: null })}
          onOpenPage={(page, section) => navigate({ agent: selected.id, view: "kb", page, section: section ?? null })}
        />
      )}
    </div>
  );
}

function AgentPicker({
  agents,
  selected,
  onSelect,
}: {
  agents: AgentSummaryDto[];
  selected: AgentSummaryDto | null;
  onSelect: (id: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-zinc-500">Select agent</span>
      <select
        value={selected?.id ?? ""}
        onChange={(e) => onSelect(e.target.value)}
        className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        {agents.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function AgentWorkspace({
  agent,
  view,
  page,
  onView,
  onOpenPage,
}: {
  agent: AgentSummaryDto;
  view: View;
  page: { path: string; section?: string } | null;
  onView: (view: View) => void;
  onOpenPage: (path: string, section?: string) => void;
}) {
  // Refetched when the agent's version changes, and now and then for fresher knowledge.
  const detail = usePolling(`agent:${agent.id}:${agent.version}`, (signal) => api.agent(agent.id, signal), 15_000);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-end justify-between gap-6 border-b border-zinc-200 px-5 pt-3">
        <div className="min-w-0 pb-2">
          <p className="truncate text-sm text-zinc-600">{agent.description}</p>
          {detail.data && <Freshness freshness={detail.data.freshness} />}
        </div>
        <nav className="flex shrink-0 gap-1 text-sm" aria-label="Views">
          <Tab active={view === "agent"} onClick={() => onView("agent")}>
            Chat
          </Tab>
          <Tab active={view === "kb"} onClick={() => onView("kb")}>
            Knowledge base
          </Tab>
        </nav>
      </div>
      {/* The chat stays mounted while the knowledge base is open, so the conversation isn't lost. */}
      <div className={view === "kb" ? "hidden" : "flex min-h-0 flex-1"}>
        {detail.data && <Chat agent={detail.data} onOpenInKnowledgeBase={onOpenPage} />}
      </div>
      {view === "kb" && <KnowledgeBase agentId={agent.id} open={page} onOpenPage={onOpenPage} />}
    </div>
  );
}

function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`-mb-px border-b-2 px-3 py-2 ${
        active ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-zinc-500 hover:text-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="max-w-md text-center">
        <h1 className="mb-2 text-lg font-semibold">{title}</h1>
        <p className="text-sm text-zinc-600">{children}</p>
      </div>
    </div>
  );
}
