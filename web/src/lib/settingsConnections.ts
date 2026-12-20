import type { Component } from "svelte";
import iconFinance from "@ktibow/iconset-material-symbols/finance";
import iconPsychology from "@ktibow/iconset-material-symbols/psychology";
import iconSearch from "@ktibow/iconset-material-symbols/search";
import iconSmartToy from "@ktibow/iconset-material-symbols/smart-toy";
import { commands } from "./commands";
import type {
  Connection,
  ConnectionPreset,
  DecisionModelConnection,
  FinanceConnection,
  LlmConnection,
  SearchConnection,
} from "./api";
import {
  DECISION_PROVIDER_IDS,
  DECISION_PROVIDER_PRESETS,
  decisionModelLabel,
  FINANCE_PROVIDER_IDS,
  FINANCE_PROVIDER_PRESETS,
  LLM_PROVIDER_IDS,
  LLM_PROVIDER_PRESETS,
  llmProviderLabel,
  parseDecisionModelConnections,
  parseFinanceConnections,
  parseLlmConnections,
  parseSearchConnections,
  SEARCH_PROVIDER_IDS,
  SEARCH_PROVIDER_PRESETS,
} from "./api";
export interface ConnectionForm {
  provider: string;
  model: string;
  baseUrl: string;
  accountId: string;
  apiKey: string;
}
function buildConnection(form: ConnectionForm, id: string): Record<string, unknown> {
  return {
    id,
    provider: form.provider,
    baseUrl: form.baseUrl.trim(),
    ...(form.model.trim() ? { model: form.model.trim() } : {}),
    ...(form.accountId.trim() ? { accountId: form.accountId.trim() } : {}),
    ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
  };
}
export interface ConnectionGroupConfig {
  group: string;
  settingKey: string;
  activeKey?: string;
  parse: (value: string | null) => Connection[];
  presets: Record<string, ConnectionPreset>;
  providerIds: string[];
  noun: string;
  header: string;
  empty: string;
  icon: Component;
  label: (connection: never) => string;
  subtitle?: (connection: never) => string;
  formOf: (connection: never) => ConnectionForm;
  build: (form: ConnectionForm, id: string) => unknown;
  verify: (payload: Record<string, unknown>) => Promise<{ ok: boolean; detail: string }>;
  uniqueProvider?: boolean;
  allowDuplicate?: boolean;
  removeNote?: string;
  activeTitle?: string;
  activeSummary?: (selected: never | null) => string;
  activeEmpty?: string;
}
function formOf(connection: Connection): ConnectionForm {
  return {
    provider: connection.provider,
    model: connection.model ?? "",
    baseUrl: connection.baseUrl,
    accountId: connection.accountId ?? "",
    apiKey: connection.apiKey ?? "",
  };
}
function defineGroup(
  base: Pick<
    ConnectionGroupConfig,
    "group" | "settingKey" | "parse" | "presets" | "providerIds" | "noun" | "header" | "empty" | "icon"
  > &
    Pick<ConnectionGroupConfig, "label" | "subtitle"> &
    Partial<ConnectionGroupConfig>,
  verify: ConnectionGroupConfig["verify"],
): ConnectionGroupConfig {
  return { ...base, formOf, build: buildConnection, verify };
}
export const LLM_CONNECTION_GROUP: ConnectionGroupConfig = defineGroup(
  {
    group: "LLM",
    settingKey: "LLM_PROVIDERS",
    activeKey: "LLM_PROVIDER",
    parse: parseLlmConnections,
    presets: LLM_PROVIDER_PRESETS,
    providerIds: LLM_PROVIDER_IDS,
    noun: "LLM provider",
    header: "Connections",
    empty: "No LLM providers yet.",
    icon: iconSmartToy,
    label: (connection: LlmConnection) => llmProviderLabel(connection),
    subtitle: (connection: LlmConnection) => connection.baseUrl,
    activeTitle: "Active provider",
    activeSummary: (selected: LlmConnection | null) =>
      selected ? llmProviderLabel(selected) : "default OpenCode pairing",
    activeEmpty: "No LLM providers configured.",
  },
  commands.llm.verify,
);
export const DECISION_CONNECTION_GROUP: ConnectionGroupConfig = defineGroup(
  {
    group: "Decision models",
    settingKey: "DECISION_MODELS",
    activeKey: "DECISION_MODEL",
    parse: parseDecisionModelConnections,
    presets: DECISION_PROVIDER_PRESETS,
    providerIds: DECISION_PROVIDER_IDS,
    noun: "decision model",
    header: "Hosted connections",
    empty: "No hosted decision models yet.",
    icon: iconPsychology,
    label: (connection: DecisionModelConnection) => decisionModelLabel(connection),
    subtitle: (connection: DecisionModelConnection) =>
      `${connection.baseUrl}${connection.accountId ? ` · account ${connection.accountId}` : ""}`,
    removeNote: "Decisions fall back to the local model or the LLM.",
    activeTitle: "Active model",
    activeSummary: (selected: DecisionModelConnection | null) =>
      selected ? decisionModelLabel(selected) : "local model / LLM fallback",
    activeEmpty: "No hosted models configured.",
  },
  commands.decision.verify,
);
export const SEARCH_CONNECTION_GROUP: ConnectionGroupConfig = defineGroup(
  {
    group: "Web search",
    settingKey: "SEARCH_PROVIDERS",
    activeKey: "SEARCH_PROVIDER",
    parse: parseSearchConnections,
    presets: SEARCH_PROVIDER_PRESETS,
    providerIds: SEARCH_PROVIDER_IDS,
    noun: "web search provider",
    header: "Providers",
    empty: "No web search providers yet.",
    icon: iconSearch,
    uniqueProvider: true,
    allowDuplicate: false,
    label: (connection: SearchConnection) => searchConnectionLabel(connection),
    subtitle: (connection: SearchConnection) => connection.baseUrl,
    activeTitle: "Active provider",
    activeSummary: (selected: SearchConnection | null) =>
      selected ? searchConnectionLabel(selected) : "no provider configured",
    activeEmpty: "No web search providers configured.",
  },
  commands.search.verify,
);
export const FINANCE_CONNECTION_GROUP: ConnectionGroupConfig = defineGroup(
  {
    group: "Finance data",
    settingKey: "FINANCE_PROVIDERS",
    parse: parseFinanceConnections,
    presets: FINANCE_PROVIDER_PRESETS,
    providerIds: FINANCE_PROVIDER_IDS,
    noun: "finance provider",
    header: "Providers",
    empty: "No finance data providers yet.",
    icon: iconFinance,
    uniqueProvider: true,
    allowDuplicate: false,
    label: (connection: FinanceConnection) =>
      FINANCE_PROVIDER_PRESETS[connection.provider]?.label ?? connection.provider,
    subtitle: (connection: FinanceConnection) =>
      connection.model ? `${connection.baseUrl} · ${connection.model}` : connection.baseUrl,
  },
  commands.finance.verify,
);
function searchConnectionLabel(connection: SearchConnection): string {
  return SEARCH_PROVIDER_PRESETS[connection.provider]?.label ?? connection.provider;
}
