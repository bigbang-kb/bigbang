import type { ConversationDto } from "../../../src/shared/api";

interface Props {
  conversations: ConversationDto[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

/** The caller's earlier conversations with this agent. */
export function History({ conversations, selectedId, onSelect, onNew }: Props) {
  return (
    <nav className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 md:flex" aria-label="Your conversations">
      <div className="p-3">
        <button
          type="button"
          onClick={onNew}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-left text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          + New chat
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {conversations && conversations.length === 0 && (
          <p className="px-2 py-1 text-xs text-zinc-400">Your conversations with this agent appear here.</p>
        )}
        <ul className="space-y-0.5">
          {conversations?.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                aria-current={c.id === selectedId ? "true" : undefined}
                className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                  c.id === selectedId ? "bg-indigo-100 text-indigo-900" : "text-zinc-700 hover:bg-zinc-200/60"
                }`}
                title={c.title}
              >
                <span className="block truncate">{c.title}</span>
                <span className="block text-xs text-zinc-400">{when(c.updatedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

/** "14:05" today, "Mon 14:05" this week, else "12 Dec". */
function when(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  if (now.getTime() - d.getTime() < 6 * 24 * 60 * 60 * 1000) return `${d.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
