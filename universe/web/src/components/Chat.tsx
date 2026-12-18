// Chat with one agent. The server keeps the conversation; the client sends
// only the new question with the conversation's id.
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { AgentDetailDto, ChatDataParts, ChatRequestDto, CitationDto, MessageMetadataDto } from "../../../src/shared/api";
import { CITE_HREF, linkCitations, toolActivity } from "../chat/answer";
import { CitationChip } from "./CitationChip";
import { PageView } from "./KnowledgeBase";
import { Markdown } from "./Markdown";

type ChatMessage = UIMessage<MessageMetadataDto, ChatDataParts>;

interface Props {
  agent: AgentDetailDto;
  /** Opens a page in the knowledge base tab. */
  onOpenInKnowledgeBase: (path: string, section?: string) => void;
}

export function Chat({ agent, onOpenInKnowledgeBase }: Props) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport<ChatMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ messages }) => {
          const last = messages.at(-1);
          const body: ChatRequestDto = { agentId: agent.id, question: last ? textOf(last) : "" };
          const conversationId = messages.findLast((m) => m.metadata?.conversationId)?.metadata?.conversationId;
          if (conversationId) body.conversationId = conversationId;
          return { body };
        },
      }),
    [agent.id],
  );
  const { messages, sendMessage, status, stop, error, setMessages, clearError } = useChat<ChatMessage>({ transport });
  const [panel, setPanel] = useState<{ path: string; section?: string } | null>(null);
  const busy = status === "submitted" || status === "streaming";

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    clearError();
    void sendMessage({ text });
  };

  const newChat = () => {
    stop();
    setMessages([]);
    clearError();
    setPanel(null);
  };

  const openPage = (path: string, section?: string) => setPanel(section ? { path, section } : { path });

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <Transcript
          agent={agent}
          messages={messages}
          status={status}
          onAsk={ask}
          onOpenPage={openPage}
        />
        {error && <ErrorLine error={error} />}
        <Composer busy={busy} onSend={ask} onStop={stop} onNewChat={messages.length > 0 ? newChat : undefined} name={agent.name} />
      </div>
      {panel && (
        <aside className="flex w-[min(40rem,45vw)] shrink-0 flex-col border-l border-zinc-200 bg-white" aria-label="Cited page">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-2 text-sm">
            <button type="button" className="text-indigo-700 hover:underline" onClick={() => onOpenInKnowledgeBase(panel.path, panel.section)}>
              Open in knowledge base
            </button>
            <button type="button" className="rounded px-2 py-1 text-zinc-500 hover:bg-zinc-100" onClick={() => setPanel(null)} aria-label="Close">
              ✕
            </button>
          </div>
          <PageView agentId={agent.id} path={panel.path} section={panel.section} onOpenPage={openPage} compact />
        </aside>
      )}
    </div>
  );
}

function Transcript({
  agent,
  messages,
  status,
  onAsk,
  onOpenPage,
}: {
  agent: AgentDetailDto;
  messages: ChatMessage[];
  status: string;
  onAsk: (q: string) => void;
  onOpenPage: (path: string, section?: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  // Follow the answer as it streams, unless the reader scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  if (messages.length === 0) return <EmptyState agent={agent} onAsk={onAsk} onOpenPage={onOpenPage} />;

  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 overflow-y-auto px-5 py-6"
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-indigo-600 px-4 py-2 text-sm text-white">{textOf(m)}</div>
            </div>
          ) : (
            <AssistantMessage
              key={m.id}
              message={m}
              streaming={i === messages.length - 1 && status === "streaming"}
              onOpenPage={onOpenPage}
            />
          ),
        )}
        {status === "submitted" && <p className="text-sm text-zinc-400">Thinking…</p>}
      </div>
    </div>
  );
}

function AssistantMessage({
  message,
  streaming,
  onOpenPage,
}: {
  message: ChatMessage;
  streaming: boolean;
  onOpenPage: (path: string, section?: string) => void;
}) {
  const checked = message.parts.find((p) => p.type === "data-citations")?.data as CitationDto[] | undefined;
  const blocks: ReactNode[] = [];
  let activity: string[] = [];

  const flushActivity = (key: string) => {
    if (activity.length === 0) return;
    blocks.push(
      <ul key={key} className="space-y-0.5 text-xs text-zinc-500">
        {activity.map((a, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <span aria-hidden className="text-zinc-300">●</span>
            {a}
          </li>
        ))}
      </ul>,
    );
    activity = [];
  };

  message.parts.forEach((part, i) => {
    if (isToolUIPart(part)) {
      const failed = part.state === "output-error" || (part.state === "output-available" && hasError(part.output));
      activity.push(`${toolActivity(getToolName(part), part.input)}${failed ? " (failed)" : ""}`);
      return;
    }
    if (part.type === "text" && part.text.trim()) {
      flushActivity(`a${i}`);
      const { text, chips } = linkCitations(part.text, checked ?? null);
      blocks.push(
        <Markdown
          key={`t${i}`}
          text={text}
          pagePath="index.md"
          onOpenPage={onOpenPage}
          diagrams={!streaming}
          renderAnchor={(href) => {
            if (!href.startsWith(CITE_HREF)) return undefined;
            const chip = chips[Number(href.slice(CITE_HREF.length))];
            return chip ? <CitationChip citation={chip} onOpenPage={onOpenPage} /> : null;
          }}
        />,
      );
    }
  });
  flushActivity("end");

  const unverified = checked?.filter((c) => !c.verified).length ?? 0;
  return (
    <div className="space-y-3">
      {blocks}
      {streaming && blocks.length === 0 && <p className="text-sm text-zinc-400">Thinking…</p>}
      {unverified > 0 && (
        <p className="text-xs text-zinc-400">
          {unverified === 1 ? "1 citation" : `${unverified} citations`} couldn't be verified: the agent didn't read what it cited. Treat those
          statements with care.
        </p>
      )}
    </div>
  );
}

function EmptyState({
  agent,
  onAsk,
  onOpenPage,
}: {
  agent: AgentDetailDto;
  onAsk: (q: string) => void;
  onOpenPage: (path: string, section?: string) => void;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-10">
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-1 text-xl font-semibold">Ask {agent.name} anything</h1>
        <p className="mb-6 text-sm text-zinc-500">
          Answers come from its knowledge base, with links to the pages they rely on.{" "}
          <button type="button" className="text-indigo-700 hover:underline" onClick={() => onOpenPage("index.md")}>
            See what it knows
          </button>
          .
        </p>
        {agent.starterQuestions.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {agent.starterQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onAsk(q)}
                className="rounded-lg border border-zinc-200 px-3 py-2 text-left text-sm text-zinc-700 hover:border-indigo-300 hover:bg-indigo-50"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Composer({
  busy,
  onSend,
  onStop,
  onNewChat,
  name,
}: {
  busy: boolean;
  onSend: (q: string) => void;
  onStop: () => void;
  onNewChat: (() => void) | undefined;
  name: string;
}) {
  const [draft, setDraft] = useState("");
  const send = () => {
    if (!draft.trim() || busy) return;
    onSend(draft);
    setDraft("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="border-t border-zinc-200 bg-white px-5 py-3">
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        {onNewChat && (
          <button type="button" onClick={onNewChat} className="shrink-0 rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
            New chat
          </button>
        )}
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={Math.min(6, Math.max(1, draft.split("\n").length))}
          maxLength={8000}
          placeholder={`Ask ${name} a question`}
          aria-label="Your question"
          className="min-h-[2.5rem] flex-1 resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
        {busy ? (
          <button type="button" onClick={onStop} className="shrink-0 rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700">
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={send}
            disabled={!draft.trim()}
            className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}

function ErrorLine({ error }: { error: Error }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-2">
      <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{errorMessage(error)}</p>
    </div>
  );
}

/** The server's own message when there is one ({"error": "..."}), else a general one. */
function errorMessage(error: Error): string {
  try {
    const body = JSON.parse(error.message) as { error?: unknown };
    if (typeof body.error === "string") return body.error;
  } catch {
    // Not JSON: a stream error, already written for people.
  }
  return error.message || "Something went wrong. Try again.";
}

function hasError(output: unknown): boolean {
  return typeof output === "object" && output !== null && "error" in output;
}

function textOf(message: ChatMessage): string {
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
}
