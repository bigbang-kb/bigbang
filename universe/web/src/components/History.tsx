import type { ConversationDto } from "../../../src/shared/api";
import { PlusIcon, SidebarIcon } from "./Icons";

interface Props {
  conversations: ConversationDto[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  collapsed: boolean;
  onToggle: () => void;
}

/** The caller's earlier conversations with this agent, grouped by when they were last used. */
export function History({ conversations, selectedId, onSelect, onNew, collapsed, onToggle }: Props) {
  if (collapsed) {
    return (
      <nav className="hidden w-14 shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-zinc-50 py-3 md:flex" aria-label="Your conversations">
        <IconButton label="Show conversations" onClick={onToggle}>
          <SidebarIcon width={18} height={18} />
        </IconButton>
        <IconButton label="New chat" onClick={onNew}>
          <PlusIcon width={18} height={18} />
        </IconButton>
      </nav>
    );
  }

  const groups = groupByDay(conversations ?? []);
  return (
    <nav className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 md:flex" aria-label="Your conversations">
      <div className="flex items-center gap-1 p-3">
        <button
          type="button"
          onClick={onNew}
          className="flex flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-200/70"
        >
          <PlusIcon width={18} height={18} />
          New chat
        </button>
        <IconButton label="Hide conversations" onClick={onToggle}>
          <SidebarIcon width={18} height={18} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {conversations && conversations.length === 0 && (
          <p className="px-2.5 py-1 text-xs text-zinc-400">Your conversations with this agent appear here.</p>
        )}
        {groups.map(([label, items]) => (
          <section key={label} className="mb-3">
            <h2 className="px-2.5 pb-1 pt-2 text-xs font-medium text-zinc-500">{label}</h2>
            <ul className="space-y-0.5">
              {items.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(c.id)}
                    aria-current={c.id === selectedId ? "true" : undefined}
                    className={`w-full truncate rounded-lg px-2.5 py-2 text-left text-sm ${
                      c.id === selectedId ? "bg-zinc-200 text-zinc-900" : "text-zinc-700 hover:bg-zinc-200/60"
                    }`}
                    title={`${c.title}\n${new Date(c.updatedAt).toLocaleString()}`}
                  >
                    {c.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </nav>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200/70"
    >
      {children}
    </button>
  );
}

const GROUPS = ["Today", "Yesterday", "Previous 7 days", "Older"] as const;

/** Conversations (newest first) under Today, Yesterday, Previous 7 days and Older; empty groups left out. */
function groupByDay(conversations: ConversationDto[], now = new Date()): [string, ConversationDto[]][] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  const buckets = new Map<string, ConversationDto[]>(GROUPS.map((g) => [g, []]));
  for (const c of conversations) {
    const t = new Date(c.updatedAt).getTime();
    const group = t >= startOfToday ? "Today" : t >= startOfToday - day ? "Yesterday" : t >= startOfToday - 7 * day ? "Previous 7 days" : "Older";
    buckets.get(group)!.push(c);
  }
  return [...buckets].filter(([, items]) => items.length > 0);
}
