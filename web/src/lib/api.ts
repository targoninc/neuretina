// Connection types, presets and labels come from the capability modules the
// server uses, so the UI and the engine cannot drift apart.
import type { Connection, ConnectionPreset } from "../../../src/capabilities/connections.ts";
import { parseJsonValue } from "../../../src/core/json.ts";
import {
  DECISION_PROVIDER_PRESETS,
  DECISION_PROVIDER_IDS,
  decisionModelLabel,
  parseDecisionModelConnections as parseDecisionModels,
  type DecisionModelConnection,
  type DecisionProviderId,
} from "../../../src/capabilities/decision/DecisionProviders.ts";
import {
  FINANCE_PROVIDER_IDS,
  FINANCE_PROVIDER_PRESETS,
  parseFinanceConnections as parseFinance,
  type FinanceConnection,
  type FinanceProviderId,
} from "../../../src/capabilities/finance/FinanceProviders.ts";
import {
  LLM_PROVIDER_PRESETS,
  LLM_PROVIDER_IDS,
  llmProviderLabel,
  parseLlmConnections as parseLlm,
  type LlmConnection,
  type LlmProviderId,
} from "../../../src/capabilities/llm/LlmProviders.ts";
import {
  SEARCH_PROVIDER_IDS,
  SEARCH_PROVIDER_PRESETS,
  parseSearchConnections as parseSearch,
  type SearchConnection,
  type SearchProviderId,
} from "../../../src/capabilities/search/SearchProviders.ts";
import type { SearchMedia } from "../../../src/capabilities/search/SearchProvider.ts";
import type { SettingInfo, SettingKind, SettingSource } from "../../../src/config/settings.ts";
import type { CostLine, CostReport } from "../../../src/core/cost/CostTracker.ts";
import type { DomainEvent } from "../../../src/core/events/types.ts";
import type {
  StepInputSpec,
  StepOutputInfo,
  WorkflowInfo as WorkflowDefinitionInfo,
  WorkflowInputSpec,
  WorkflowStepInfo,
} from "../../../src/core/workflow/definition.ts";
import type { Artifact } from "../../../src/domain/artifacts/ArtifactRepository.ts";
import type {
  DeliveryAttachment,
  DeliveryChannel,
  DeliveryChannelType,
  DeliveryRecord,
  DeliveryTarget,
  DeliveryWorkflow,
} from "../../../src/domain/delivery/DeliveryRepository.ts";
import type { WorkflowRunStatus } from "../../../src/domain/runs/WorkflowRunRepository.ts";
import type { Topic } from "../../../src/domain/topics/TopicRepository.ts";
import type { TimelineEvent } from "../../../src/domain/events/EventRepository.ts";
import type { ScheduledJob } from "../../../src/domain/jobs/JobRepository.ts";
import type { ReportSource } from "../../../src/domain/reports/ReportRepository.ts";
// These shapes are the server's; re-exporting them keeps the UI in lockstep.
export type {
  CostLine,
  CostReport,
  DeliveryAttachment as DeliveryAttachmentInfo,
  DeliveryChannel as DeliveryChannelInfo,
  DeliveryChannelType,
  DeliveryRecord,
  DeliveryTarget as DeliveryTargetInfo,
  DeliveryWorkflow as DeliveryWorkflowInfo,
  ReportSource,
  ScheduledJob,
  SearchMedia as ReportSourceMedia,
  TimelineEvent,
  Topic,
  WorkflowRunStatus,
};
export type ArtifactInfo = Omit<Artifact, "data">;
export interface Report {
  id: string;
  artifactId: string;
  createdAt: number;
  correlationId?: string;
  contextId?: string;
  workflow?: string;
  topics: string[];
  artifacts: ArtifactInfo[];
  markdown: string;
  narration: string;
  sources: ReportSource[];
  audioArtifactId?: string;
  hasAudio: boolean;
  audioMime?: string;
  audioDurationMs?: number;
}
export interface ReportAudio {
  dataUrl: string;
  mimeType: string;
  durationMs: number | null;
}
export interface SharedTimeline {
  artifact: ArtifactInfo;
  events: TimelineEvent[];
}
export interface SharedReport {
  id: string;
  createdAt: number;
  topics: string[];
  markdown: string;
  narration: string;
  sources: ReportSource[];
  hasAudio: boolean;
  audioMime?: string;
  audioDurationMs?: number;
  timeline?: SharedTimeline;
}
// The data-transfer types are the server's, so exports and imports cannot
// disagree about the bundle shape.
export type {
  DataBundle,
  ImportSummary as DataImportSummary,
} from "../../../src/commands/dataTransfer.ts";
// Workflow shapes are the definition module's; the web only adds the fields
// the list command decorates them with.
export type {
  StepInputSpec as WorkflowStepInputInfo,
  StepOutputInfo as WorkflowStepOutputInfo,
  WorkflowInputSpec as WorkflowInputInfo,
  WorkflowStepInfo,
};
export type WorkflowInfo = WorkflowDefinitionInfo & {
  user?: boolean;
  inputValues?: Record<string, unknown>;
  stopAfter?: string;
};
export interface UserWorkflowInfo {
  id: string;
  name: string;
  inputs: Record<string, unknown>;
  stopAfter?: string;
}
export interface AppContextInfo {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  topics: number;
  jobs: number;
  runs: number;
  artifacts: number;
}
export interface WorkflowRunInfo {
  id: string;
  workflow: string;
  contextId: string;
  trigger: string;
  triggerDetail: Record<string, unknown>;
  status: WorkflowRunStatus;
  input: Record<string, unknown>;
  output?: unknown;
  error?: string;
  startedAt: number;
  finishedAt?: number;
  cost?: CostReport;
}
export type WorkflowRunDetail = WorkflowRunInfo & { artifacts: ArtifactInfo[] };
export type { DomainEvent };
export type BlueskyMode = "authenticated" | "public";
export interface AppConfigInfo {
  integrations: {
    llm: boolean;
    search: boolean;
    tts: boolean;
    bluesky: BlueskyMode;
    matrix: boolean;
  };
  defaults: {
    briefCron: string;
    searchRecency: string;
    searchResultsPerProvider: number;
    briefLanguage: string;
  };
  timezone: string;
  llm: { provider: string; model: string; baseUrl: string };
  tts: { provider: string; baseUrl: string; model: string; voiceId: string; outputFormat: string };
  matrix: { roomId?: string };
}
export type { SettingInfo, SettingKind, SettingSource };
export {
  DECISION_PROVIDER_PRESETS,
  DECISION_PROVIDER_IDS,
  decisionModelLabel,
  FINANCE_PROVIDER_IDS,
  FINANCE_PROVIDER_PRESETS,
  LLM_PROVIDER_PRESETS,
  LLM_PROVIDER_IDS,
  llmProviderLabel,
  SEARCH_PROVIDER_IDS,
  SEARCH_PROVIDER_PRESETS,
};
export type {
  Connection,
  ConnectionPreset,
  DecisionModelConnection,
  DecisionProviderId,
  FinanceConnection,
  FinanceProviderId,
  LlmConnection,
  LlmProviderId,
  SearchConnection,
  SearchProviderId,
};
function parseJsonSetting<T>(
  value: string | null | undefined,
  parse: (value: unknown) => T[] | undefined,
): T[] {
  if (!value) return [];
  return parse(parseJsonValue<unknown>(value, [])) ?? [];
}
export function parseDecisionModelConnections(
  value: string | null | undefined,
): DecisionModelConnection[] {
  return parseJsonSetting(value, parseDecisionModels);
}
export function parseLlmConnections(value: string | null | undefined): LlmConnection[] {
  return parseJsonSetting(value, parseLlm);
}
export function parseSearchConnections(value: string | null | undefined): SearchConnection[] {
  return parseJsonSetting(value, parseSearch);
}
export function parseFinanceConnections(value: string | null | undefined): FinanceConnection[] {
  return parseJsonSetting(value, parseFinance);
}
export async function fetchSharedReport(token: string): Promise<SharedReport> {
  const response = await fetch(`/api/share/report/${encodeURIComponent(token)}`);
  const body = (await response.json().catch(() => ({}))) as {
    report?: SharedReport;
    error?: string;
  };
  if (!response.ok || !body.report) {
    throw new Error(body.error ?? `${response.status} ${response.statusText}`);
  }
  return body.report;
}
