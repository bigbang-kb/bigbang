// Calls to universe's API.
import type { AgentDetailDto, AgentListDto, ErrorDto, PageDto, PageListDto } from "../../src/shared/api";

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

const enc = encodeURIComponent;

export const api = {
  agents: (signal?: AbortSignal) => getJson<AgentListDto>("/api/agents", signal),
  agent: (id: string, signal?: AbortSignal) => getJson<AgentDetailDto>(`/api/agents/${enc(id)}`, signal),
  pages: (id: string, signal?: AbortSignal) => getJson<PageListDto>(`/api/agents/${enc(id)}/pages`, signal),
  page: (id: string, path: string, signal?: AbortSignal) =>
    getJson<PageDto>(`/api/agents/${enc(id)}/pages/${path.split("/").map(enc).join("/")}`, signal),
};
