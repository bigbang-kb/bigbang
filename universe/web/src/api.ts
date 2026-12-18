// Calls to universe's API.
import type {
  AgentDetailDto,
  AgentListDto,
  ConversationDetailDto,
  ConversationListDto,
  ErrorDto,
  FeedbackRequestDto,
  PageDto,
  PageListDto,
} from "../../src/shared/api";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { accept: "application/json" } });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: res.statusText }))) as ErrorDto;
    throw new ApiError(res.status, body.error);
  }
  return (await res.json()) as T;
}

async function postJson(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: res.statusText }))) as ErrorDto;
    throw new ApiError(res.status, err.error);
  }
}

const enc = encodeURIComponent;

export const api = {
  agents: (signal?: AbortSignal) => getJson<AgentListDto>("/api/agents", signal),
  agent: (id: string, signal?: AbortSignal) => getJson<AgentDetailDto>(`/api/agents/${enc(id)}`, signal),
  pages: (id: string, signal?: AbortSignal) => getJson<PageListDto>(`/api/agents/${enc(id)}/pages`, signal),
  page: (id: string, path: string, signal?: AbortSignal) =>
    getJson<PageDto>(`/api/agents/${enc(id)}/pages/${path.split("/").map(enc).join("/")}`, signal),
  conversations: (agentId: string, signal?: AbortSignal) =>
    getJson<ConversationListDto>(`/api/conversations?agentId=${enc(agentId)}`, signal),
  conversation: (id: string, signal?: AbortSignal) => getJson<ConversationDetailDto>(`/api/conversations/${enc(id)}`, signal),
  feedback: (body: FeedbackRequestDto) => postJson("/api/feedback", body),
};
