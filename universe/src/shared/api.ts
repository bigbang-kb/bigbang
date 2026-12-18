// The shapes the HTTP API returns, shared by the server and the web app.

export interface SourceFreshnessDto {
  id: string;
  revision: string | null;
  from: string | null;
}

export interface FreshnessDto {
  generated: string;
  hubCommit: string | null;
  hubDirty: boolean;
  sources: SourceFreshnessDto[];
}

export interface AgentSummaryDto {
  id: string;
  project: string;
  name: string;
  description: string;
  status: "active" | "archived";
  version: number;
}

export interface AgentListDto {
  agents: AgentSummaryDto[];
}

export interface AgentDetailDto extends AgentSummaryDto {
  model: string;
  about: string | null;
  starterQuestions: string[];
  freshness: FreshnessDto;
}

export interface PageInfoDto {
  path: string;
  title: string;
  summary: string;
  kind: string;
}

export interface PageListDto {
  pages: PageInfoDto[];
}

export interface PageDto {
  path: string;
  title: string;
  summary: string;
  text: string;
  section: string | null;
  sections: { slug: string; heading: string }[];
}

export interface HealthDto {
  service: "bigbang-universe";
  version: string;
  mode: "local" | "shared";
}

export interface ErrorDto {
  error: string;
  details?: string[];
}

/** What the client learns about each citation, in the "data-citations" part of an answer. */
export interface CitationDto {
  raw: string;
  kind: "kb" | "src";
  verified: boolean;
  reason?: "not_retrieved" | "lines_outside" | "wrong_revision" | "unknown_page" | "unknown_source";
  /** For kb citations: the page and section to open. */
  page?: { path: string; section: string | null };
  /** For src citations: where the file is. */
  source?: { id: string; path: string; lineStart: number | null; lineEnd: number | null; url?: string | null };
}

/** Metadata on every chat message. */
export interface MessageMetadataDto {
  conversationId: string;
  runId?: string;
  /** The model that answered, as provider:model. */
  model?: string;
  createdAt?: string;
}

/** A conversation in the history list. */
export interface ConversationDto {
  id: string;
  agentId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationListDto {
  conversations: ConversationDto[];
}

export interface FeedbackDto {
  rating: 1 | -1;
  comment: string | null;
}

/** A conversation reopened: its messages, and feedback on its answers by message id. */
export interface ConversationDetailDto {
  conversation: ConversationDto;
  messages: unknown[];
  feedback: Record<string, FeedbackDto>;
}

export interface FeedbackRequestDto {
  messageId: string;
  /** 0 takes the feedback back. */
  rating: 1 | -1 | 0;
  comment?: string;
}

/** The custom data parts of a chat message, by name. */
// A type, not an interface: the AI SDK needs it to fit Record<string, unknown>.
export type ChatDataParts = {
  citations: CitationDto[];
};

export interface ChatRequestDto {
  agentId: string;
  conversationId?: string;
  question: string;
}
