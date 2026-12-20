import type { LogLevel } from "../core/logger.ts";
import { boolOr, domainList, numberOr, optionalText } from "./parse.ts";
import type { SearchRecency } from "../capabilities/search/SearchProvider.ts";
import type { SearchConnection } from "../capabilities/search/SearchProviders.ts";
import type { FinanceConnection } from "../capabilities/finance/FinanceProviders.ts";
import type { DecisionModelConnection } from "../capabilities/decision/DecisionProviders.ts";
import {
  activeLlmConnection,
  isLlmConnectionConfigured,
  type LlmConnection,
} from "../capabilities/llm/LlmProviders.ts";
export type { SearchRecency };
export const DEFAULT_SEARCH_DOMAINS = [
  "wikipedia.org",
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "npr.org",
  "theguardian.com",
  "nytimes.com",
  "washingtonpost.com",
  "ft.com",
  "economist.com",
  "bloomberg.com",
  "cnbc.com",
  "aljazeera.com",
  "dw.com",
  "arstechnica.com",
  "theverge.com",
  "techcrunch.com",
  "nature.com",
  "science.org",
  ".gov",
];
export interface AppConfig {
  port: number;
  dbPath: string;
  webDist: string | null;
  appUrl?: string;
  timezone: string;
  logLevel: LogLevel;
  auth: {
    adminUsername: string;
    globalPassword?: string;
    sessionSecret?: string;
    sessionTtlHours: number;
  };
  startup: {
    enabled: boolean;
    announce: boolean;
  };
  defaults: {
    briefCron: string;
    searchRecency: SearchRecency;
    searchResultsPerProvider: number;
    searchDomains: string[];
    eventTagModel?: string;
    briefLanguage: string;
  };
  llmProviders: LlmConnection[];
  llmProvider?: string;
  searchProviders: SearchConnection[];
  searchProvider?: string;
  financeProviders: FinanceConnection[];
  yahoo: {
    clientId?: string;
    clientSecret?: string;
  };
  qwenTts: {
    baseUrl: string;
    model: string;
    voiceId: string;
    outputFormat: string;
    requestFormat?: string;
    language?: string;
    speed: number;
    apiKey?: string;
    timeoutMs: number;
  };
  elevenlabs: {
    apiKey?: string;
    baseUrl: string;
    modelId: string;
    voiceId: string;
    outputFormat: string;
    speed: number;
    maxCharsPerRequest: number;
  };
  tts: {
    provider: "qwen" | "elevenlabs";
  };
  laya: {
    enabled: boolean;
    modelDir: string;
    confidenceThreshold: number;
  };
  decisionModels: DecisionModelConnection[];
  decisionModel?: string;
  bluesky: {
    identifier?: string;
    appPassword?: string;
    pdsUrl?: string;
    publicUrl: string;
  };
}
export type Env = Record<string, string | undefined>;
export function loadConfig(env: Env = Bun.env): AppConfig {
  const str = (name: string, fallback?: string): string | undefined =>
    optionalText(env[name]) ?? fallback;
  const num = (name: string, fallback: number): number => numberOr(env[name], fallback);
  const bool = (name: string, fallback: boolean): boolean => boolOr(env[name], fallback);
  return {
    port: num("PORT", 8080),
    dbPath: str("DB_PATH", "./data/app.db")!,
    webDist: str("WEB_DIST") ?? null,
    appUrl: str("APP_URL"),
    timezone: str("TZ", "UTC")!,
    logLevel: str("LOG_LEVEL", "info") as LogLevel,
    auth: {
      adminUsername: str("ADMIN_USERNAME", "admin")!,
      globalPassword: str("AUTH_GLOBAL_PASSWORD"),
      sessionSecret: str("AUTH_SESSION_SECRET"),
      sessionTtlHours: num("AUTH_SESSION_TTL_HOURS", 720),
    },
    startup: {
      enabled: bool("STARTUP_CHECK", true),
      announce: bool("STARTUP_ANNOUNCE", false),
    },
    defaults: {
      briefCron: str("DEFAULT_BRIEF_CRON", "0 7 * * *")!,
      searchRecency: (str("DEFAULT_SEARCH_RECENCY", "3days") ?? "3days") as SearchRecency,
      searchResultsPerProvider: num("DEFAULT_SEARCH_RESULTS", 6),
      searchDomains: domainList(env.DEFAULT_SEARCH_DOMAINS, DEFAULT_SEARCH_DOMAINS),
      eventTagModel: str("EVENTS_TAG_MODEL") || undefined,
      briefLanguage: str("DEFAULT_BRIEF_LANGUAGE", "en")!,
    },
    // LLM, web-search and finance connections are user-owned (they carry API
    // keys and live in the UI settings, never in the deployment environment).
    llmProviders: [],
    llmProvider: undefined,
    searchProviders: [],
    searchProvider: undefined,
    financeProviders: [],
    yahoo: {
      clientId: str("YAHOO_CLIENT_ID"),
      clientSecret: str("YAHOO_CLIENT_SECRET"),
    },
    qwenTts: {
      // User-owned settings: UI only.
      baseUrl: "",
      model: "tts-1",
      voiceId: "Ryan",
      outputFormat: "opus",
      requestFormat: undefined,
      language: undefined,
      speed: 1,
      apiKey: undefined,
      // Local CPU inference runs several times slower than real time, so the
      // default leaves room for a minute of narration.
      timeoutMs: 600_000,
    },
    elevenlabs: {
      // User-owned settings: UI only.
      apiKey: undefined,
      baseUrl: "https://api.elevenlabs.io",
      modelId: "eleven_v4",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      outputFormat: "opus_48000_128",
      speed: 1.15,
      maxCharsPerRequest: 2600,
    },
    tts: {
      provider: "qwen",
    },
    laya: {
      enabled: bool("LAYA_ENABLED", true),
      modelDir: str("LAYA_MODEL_DIR", "./data/models/laya")!,
      confidenceThreshold: num("LAYA_CONFIDENCE_THRESHOLD", 0.55),
    },
    // Hosted decision models are user-owned (connections and keys live in
    // the UI settings, never in the deployment environment).
    decisionModels: [],
    decisionModel: undefined,
    bluesky: {
      // User-owned credentials: UI settings only.
      identifier: undefined,
      appPassword: undefined,
      pdsUrl: undefined,
      publicUrl: "https://public.api.bsky.app",
    },
  };
}
export const LEGACY_MATRIX_KEYS = [
  "MATRIX_HOMESERVER_URL",
  "MATRIX_ACCESS_TOKEN",
  "MATRIX_USERNAME",
  "MATRIX_PASSWORD",
  "MATRIX_ROOM_ID",
  "MATRIX_ALLOWED_SENDERS",
] as const;
export interface ConfigStatus {
  llm: boolean;
  search: boolean;
  tts: boolean;
  bluesky: "authenticated" | "public";
}
export function configStatus(config: AppConfig): ConfigStatus {
  return {
    llm: isLlmConnectionConfigured(
      activeLlmConnection(config.llmProviders, config.llmProvider),
    ),
    search: Array.isArray(config.searchProviders) && config.searchProviders.length > 0,
    tts:
      config.tts.provider === "elevenlabs"
        ? Boolean(config.elevenlabs.apiKey)
        : Boolean(config.qwenTts.baseUrl),
    bluesky:
      config.bluesky.identifier && config.bluesky.appPassword ? "authenticated" : "public",
  };
}
