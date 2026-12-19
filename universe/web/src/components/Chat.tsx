// Chat with one agent. The server keeps the conversation; the client sends
// only the new question with the conversation's id.
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type {
  AgentDetailDto,
  ChatDataParts,
  ChatRequestDto,
  CitationDto,
  FeedbackDto,
  MessageMetadataDto,
} from "../../../src/shared/api";
import { api } from "../api";
import { usePolling } from "../usePolling";
import { CITE_HREF, linkCitations, toolActivity } from "../chat/answer";
import { CitationChip } from "./CitationChip";
import { Feedback } from "./Feedback";
import { History } from "./History";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, ChevronIcon, CopyIcon, StopIcon } from "./Icons";
import { PageView } from "./KnowledgeBase";
import { Markdown } from "./Markdown";

type ChatMessage = UIMessage<MessageMetadataDto, ChatDataParts>;

interface Props {
  agent: AgentDetailDto;
  /** Opens a page in the knowledge base tab. */
  onOpenInKnowledgeBase: (path: string, section?: string) => void;
}

/** One conversation on screen: a new one, or one reopened from the history. */
interface Session {
  key: string;
  conversationId: string | null;
  messages: ChatMessage[];
  feedback: Record<string, FeedbackDto>;
}

const SIDEBAR_KEY = "universe.sidebar";

const newSession = (): Session => ({ key: crypto.randomUUID(), conversationId: null, messages: [], feedback: {} });

export function Chat({ agent, onOpenInKnowledgeBase }: Props) {
  const [session, setSession] = useState<Session>(newSession);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ path: string; section?: string } | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "collapsed");
  const toggleSidebar = () =>
    setSidebarCollapsed((c) => {
      localStorage.setItem(SIDEBAR_KEY, c ? "open" : "collapsed");
      return !c;
    });
  const history = usePolling(`conversations:${agent.id}`, (signal) => api.conversations(agent.id, signal), 60_000);

  const openPage = (path: string, section?: string) => setPanel(section ? { path, section } : { path });

  const startNew = () => {
    setSession(newSession());
    setSelectedId(null);
    setOpenError(null);
    setPanel(null);
  };

  const reopen = async (id: string) => {
    setOpenError(null);
    try {
      const detail = await api.conversation(id);
      setSession({ key: id, conversationId: id, messages: detail.messages as ChatMessage[], feedback: detail.feedback });
      setSelectedId(id);
      setPanel(null);
    } catch {
      setOpenError("That conversation couldn't be opened.");
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <History
        conversations={history.data?.conversations ?? null}
        selectedId={selectedId}
        onSelect={reopen}
        onNew={startNew}
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {openError && <ErrorLine message={openError} />}
        <ChatSession
          key={`${agent.id}:${session.key}`}
          agent={agent}
          session={session}
          onOpenPage={openPage}
          onAnswered={(conversationId) => {
            setSelectedId(conversationId);
            history.refresh();
          }}
        />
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

function ChatSession({
  agent,
  session,
  onOpenPage,
  onAnswered,
}: {
  agent: AgentDetailDto;
  session: Session;
  onOpenPage: (path: string, section?: string) => void;
  /** Called when an answer has finished, with its conversation's id. */
  onAnswered: (conversationId: string) => void;
}) {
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
  const { messages, sendMessage, status, stop, error, clearError } = useChat<ChatMessage>({
    transport,
    messages: session.messages,
    onFinish: ({ message }) => {
      if (message.metadata?.conversationId) onAnswered(message.metadata.conversationId);
    },
  });
  const [feedback, setFeedback] = useState(session.feedback);
  const busy = status === "submitted" || status === "streaming";

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    clearError();
    void sendMessage({ text });
  };

  const rate = async (messageId: string, rating: 1 | -1 | 0, comment?: string) => {
    await api.feedback({ messageId, rating, ...(comment ? { comment } : {}) });
    setFeedback((f) => {
      const next = { ...f };
      if (rating === 0) delete next[messageId];
      else next[messageId] = { rating, comment: comment ?? (f[messageId]?.rating === rating ? f[messageId].comment : null) };
      return next;
    });
  };

  const composer = <Composer busy={busy} onSend={ask} onStop={stop} name={agent.name} />;
  const errorLine = error && <ErrorLine message={errorMessage(error)} />;

  if (messages.length === 0) {
    return <EmptyState agent={agent} onAsk={ask} onOpenPage={onOpenPage} composer={composer} error={errorLine} />;
  }
  return (
    <>
      <Transcript agent={agent} messages={messages} status={status} feedback={feedback} onRate={rate} onOpenPage={onOpenPage} />
      {errorLine}
      <div className="px-5 pb-3 pt-1">
        <div className="mx-auto max-w-3xl">
          {composer}
          <Disclaimer name={agent.name} />
        </div>
      </div>
    </>
  );
}

function Transcript({
  agent,
  messages,
  status,
  feedback,
  onRate,
  onOpenPage,
}: {
  agent: AgentDetailDto;
  messages: ChatMessage[];
  status: string;
  feedback: Record<string, FeedbackDto>;
  onRate: (messageId: string, rating: 1 | -1 | 0, comment?: string) => Promise<void>;
  onOpenPage: (path: string, section?: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [scrolledUp, setScrolledUp] = useState(false);

  // Follow the answer as it streams, unless the reader scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const toBottom = () => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const last = messages.at(-1);
  const waiting = status === "submitted" && last?.role === "user";

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto px-5 py-8"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          setScrolledUp(!pinned.current);
        }}
      >
        <div className="mx-auto max-w-3xl space-y-8">
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[80%] whitespace-pre-wrap rounded-3xl bg-zinc-100 px-5 py-2.5 text-[15px] leading-6 text-zinc-900">
                  {textOf(m)}
                </div>
              </div>
            ) : (
              <AssistantMessage
                key={m.id}
                agent={agent}
                message={m}
                streaming={i === messages.length - 1 && (status === "streaming" || status === "submitted")}
                feedback={feedback[m.id]}
                onRate={(rating, comment) => onRate(m.id, rating, comment)}
                onOpenPage={onOpenPage}
              />
            ),
          )}
          {waiting && (
            <AgentRow agent={agent}>
              <TypingDots />
            </AgentRow>
          )}
        </div>
      </div>
      {scrolledUp && (
        <button
          type="button"
          onClick={toBottom}
          aria-label="Scroll to the latest message"
          className="absolute bottom-3 left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-600 shadow-md hover:bg-zinc-50"
        >
          <ArrowDownIcon />
        </button>
      )}
    </div>
  );
}

/** The agent's avatar beside its content, as in other chat apps. */
function AgentRow({ agent, children }: { agent: AgentDetailDto; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <div
        aria-hidden
        className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white"
        title={agent.name}
      >
        {agent.name.trim().charAt(0).toUpperCase() || "?"}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function TypingDots() {
  return (
    <div className="flex h-8 items-center gap-1" role="status" aria-label="Thinking">
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="h-2 w-2 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </div>
  );
}

/**
 * What the agent did to answer. While it works, the latest step; afterwards,
 * one line that opens the full list.
 */
function Activity({ steps, live }: { steps: string[]; live: boolean }) {
  if (live) {
    return (
      <p className="flex items-center gap-2 text-sm text-zinc-500">
        <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" aria-hidden />
        {steps.at(-1)}…
      </p>
    );
  }
  return (
    <details className="group text-sm text-zinc-500">
      <summary className="flex cursor-pointer list-none items-center gap-1 hover:text-zinc-700 [&::-webkit-details-marker]:hidden">
        <ChevronIcon className="transition-transform group-open:rotate-90" />
        {steps.length === 1 ? steps[0] : `Looked at ${steps.length} things to answer`}
      </summary>
      {steps.length > 1 && (
        <ul className="mt-1.5 space-y-1 border-l border-zinc-200 pl-4 text-xs">
          {steps.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

function AssistantMessage({
  agent,
  message,
  streaming,
  feedback,
  onRate,
  onOpenPage,
}: {
  agent: AgentDetailDto;
  message: ChatMessage;
  streaming: boolean;
  feedback: FeedbackDto | undefined;
  onRate: (rating: 1 | -1 | 0, comment?: string) => Promise<void>;
  onOpenPage: (path: string, section?: string) => void;
}) {
  const checked = message.parts.find((p) => p.type === "data-citations")?.data as CitationDto[] | undefined;
  const blocks: ReactNode[] = [];
  let activity: string[] = [];

  const flushActivity = (key: string, live: boolean) => {
    if (activity.length === 0) return;
    blocks.push(<Activity key={key} steps={activity} live={live} />);
    activity = [];
  };

  message.parts.forEach((part, i) => {
    if (isToolUIPart(part)) {
      const failed = part.state === "output-error" || (part.state === "output-available" && hasError(part.output));
      activity.push(`${toolActivity(getToolName(part), part.input)}${failed ? " (failed)" : ""}`);
      return;
    }
    if (part.type === "text" && part.text.trim()) {
      flushActivity(`a${i}`, false);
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
  // Steps after the last text are still running while the answer streams.
  flushActivity("end", streaming);

  const unverified = checked?.filter((c) => !c.verified).length ?? 0;
  return (
    <AgentRow agent={agent}>
      <div className="space-y-3 text-[15px] leading-7">
        {blocks}
        {streaming && blocks.length === 0 && <TypingDots />}
        {unverified > 0 && (
          <p className="text-xs text-zinc-400">
            {unverified === 1 ? "1 citation" : `${unverified} citations`} couldn't be verified: the agent didn't read what it cited. Treat those
            statements with care.
          </p>
        )}
        {!streaming && checked && (
          <div className="-ml-1.5 flex items-center gap-1">
            <CopyButton text={textOf(message)} />
            <Feedback current={feedback} onRate={onRate} />
            {message.metadata?.model && <span className="ml-2 text-xs text-zinc-400">Answered by {modelName(message.metadata.model)}</span>}
          </div>
        )}
      </div>
    </AgentRow>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : "Copy the answer"}
      title={copied ? "Copied" : "Copy"}
      className="grid h-7 w-7 place-items-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}

function EmptyState({
  agent,
  onAsk,
  onOpenPage,
  composer,
  error,
}: {
  agent: AgentDetailDto;
  onAsk: (q: string) => void;
  onOpenPage: (path: string, section?: string) => void;
  composer: ReactNode;
  error: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-10">
        <h1 className="mb-2 text-center text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
          What would you like to know about {agent.name}?
        </h1>
        <p className="mb-8 text-center text-sm text-zinc-500">
          Answers come from its knowledge base and source code, with links to what they rely on.{" "}
          <button type="button" className="text-indigo-700 hover:underline" onClick={() => onOpenPage("index.md")}>
            See what it knows
          </button>
        </p>
        {error}
        {composer}
        {agent.starterQuestions.length > 0 && (
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            {agent.starterQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onAsk(q)}
                className="rounded-2xl border border-zinc-200 px-4 py-3 text-left text-sm leading-5 text-zinc-700 hover:bg-zinc-50"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        <Disclaimer name={agent.name} />
      </div>
    </div>
  );
}

function Disclaimer({ name }: { name: string }) {
  return (
    <p className="mt-2 text-center text-xs text-zinc-400">
      {name}'s answers come from its knowledge base and can be wrong. Check the cited sources.
    </p>
  );
}

function Composer({
  busy,
  onSend,
  onStop,
  name,
}: {
  busy: boolean;
  onSend: (q: string) => void;
  onStop: () => void;
  name: string;
}) {
  const [draft, setDraft] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  // Grow with the question, up to about eight lines, then scroll.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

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
    <div className="flex items-end gap-2 rounded-3xl border border-zinc-300 bg-white py-2 pl-5 pr-2 shadow-sm transition-shadow focus-within:border-zinc-400 focus-within:shadow-md">
      <textarea
        ref={box}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        rows={1}
        maxLength={8000}
        autoFocus
        placeholder={`Ask ${name} anything`}
        aria-label="Your question"
        className="max-h-[200px] flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-6 text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
      />
      {busy ? (
        <button
          type="button"
          onClick={onStop}
          aria-label="Stop"
          title="Stop"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-zinc-900 text-white hover:bg-zinc-700"
        >
          <StopIcon />
        </button>
      ) : (
        <button
          type="button"
          onClick={send}
          disabled={!draft.trim()}
          aria-label="Send"
          title="Send (Enter). Shift+Enter for a new line"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-600 text-white hover:bg-indigo-500 disabled:bg-zinc-200 disabled:text-zinc-400"
        >
          <ArrowUpIcon />
        </button>
      )}
    </div>
  );
}

function ErrorLine({ message }: { message: string }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-2">
      <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{message}</p>
    </div>
  );
}

/** "anthropic:claude-sonnet-5-5" → "claude-sonnet-5-5". */
function modelName(spec: string): string {
  return spec.slice(spec.indexOf(":") + 1);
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
