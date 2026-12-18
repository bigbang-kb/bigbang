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
