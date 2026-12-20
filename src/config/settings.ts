import type { SearchRecency } from "../capabilities/search/SearchProvider.ts";
import { parseSearchConnections } from "../capabilities/search/SearchProviders.ts";
import { parseFinanceConnections } from "../capabilities/finance/FinanceProviders.ts";
import { parseDecisionModelConnections } from "../capabilities/decision/DecisionProviders.ts";
import {
  LLM_PROVIDER_PRESETS,
  parseLlmConnections,
  type LlmConnection,
} from "../capabilities/llm/LlmProviders.ts";
import { ValidationError } from "../core/errors.ts";
import type { EventBus } from "../core/events/EventBus.ts";
import type { KeyValueStore } from "../domain/kv/KeyValueRepository.ts";
import type { AppConfig, Env } from "./env.ts";
import { numberOr, optionalText } from "./parse.ts";
export type SettingKind = "string" | "secret" | "number" | "boolean" | "list" | "enum" | "json";
export type SettingSource = "env" | "db" | "default";
export type SettingDefinition = Omit<SettingSpec, "path"> & {
  apply(config: AppConfig, value: string | undefined): void;
};
export interface SettingInfo {
  key: string;
  group: string;
  label: string;
  kind: SettingKind;
  options?: string[];
  defaultValue?: string;
  source: SettingSource;
  value: string | null;
  configured: boolean;
  stored: boolean;
}
export interface StoredSetting {
  key: string;
  value: string;
}
export interface SettingsServiceOptions {
  kv: KeyValueStore;
  env: Env;
  config: AppConfig;
  bus?: EventBus;
}
const DB_PREFIX = "setting:";
interface SettingSpec {
  key: string;
  group: string;
  label: string;
  kind: SettingKind;
  options?: string[];
  default?: string;
  validate?: (value: unknown) => boolean;
  path: string;
}
type Extra = Partial<Pick<SettingSpec, "options" | "default" | "validate">>;
function setting(
  group: string,
  key: string,
  label: string,
  kind: SettingKind,
  path: string,
  extra: Extra = {},
): SettingSpec {
  return { key, group, label, kind, path, ...extra };
}
const stringSetting = (group: string, key: string, label: string, path: string, def?: string) =>
  setting(group, key, label, "string", path, def === undefined ? {} : { default: def });
const secretSetting = (group: string, key: string, label: string, path: string) =>
  setting(group, key, label, "secret", path);
const numberSetting = (group: string, key: string, label: string, path: string, def: string) =>
  setting(group, key, label, "number", path, { default: def });
const enumSetting = (
  group: string,
  key: string,
  label: string,
  path: string,
  options: string[],
  def?: string,
) => setting(group, key, label, "enum", path, def === undefined ? { options } : { options, default: def });
const jsonSetting = (
  group: string,
  key: string,
  label: string,
  path: string,
  validate: (value: unknown) => boolean,
) => setting(group, key, label, "json", path, { validate });
const TTS = "Speech (Qwen3-TTS)";
const ELEVEN = "Speech (ElevenLabs)";
const TTS_FORMATS = ["opus", "wav", "mp3", "flac", "aac", "pcm"];
const SETTING_SPECS: SettingSpec[] = [
  jsonSetting("LLM", "LLM_PROVIDERS", "Configured providers", "llmProviders", (v) => parseLlmConnections(v) !== undefined),
  stringSetting("LLM", "LLM_PROVIDER", "Active provider", "llmProvider"),
  jsonSetting("Decision models", "DECISION_MODELS", "Configured models", "decisionModels", (v) => parseDecisionModelConnections(v) !== undefined),
  stringSetting("Decision models", "DECISION_MODEL", "Active model", "decisionModel"),
  jsonSetting("Web search", "SEARCH_PROVIDERS", "Configured providers", "searchProviders", (v) => parseSearchConnections(v) !== undefined),
  stringSetting("Web search", "SEARCH_PROVIDER", "Active provider", "searchProvider"),
  jsonSetting("Finance data", "FINANCE_PROVIDERS", "Configured providers", "financeProviders", (v) => parseFinanceConnections(v) !== undefined),
  enumSetting("Speech", "TTS_PROVIDER", "Provider", "tts.provider", ["qwen", "elevenlabs"], "qwen"),
  stringSetting(TTS, "QWEN_TTS_BASE_URL", "Base URL", "qwenTts.baseUrl", ""),
  stringSetting(TTS, "QWEN_TTS_MODEL", "Model", "qwenTts.model", "tts-1"),
  stringSetting(TTS, "QWEN_TTS_VOICE", "Voice", "qwenTts.voiceId", "Ryan"),
  enumSetting(TTS, "QWEN_TTS_FORMAT", "Output format", "qwenTts.outputFormat", TTS_FORMATS, "opus"),
  enumSetting(TTS, "QWEN_TTS_REQUEST_FORMAT", "Server request format", "qwenTts.requestFormat", TTS_FORMATS),
  numberSetting(TTS, "QWEN_TTS_SPEED", "Speed", "qwenTts.speed", "1"),
  stringSetting(TTS, "QWEN_TTS_LANGUAGE", "Language", "qwenTts.language"),
  secretSetting(TTS, "QWEN_TTS_API_KEY", "API key", "qwenTts.apiKey"),
  numberSetting(TTS, "QWEN_TTS_TIMEOUT_MS", "Synthesis timeout (ms)", "qwenTts.timeoutMs", "600000"),
  secretSetting(ELEVEN, "KEY_ELEVENLABS", "API key", "elevenlabs.apiKey"),
  stringSetting(ELEVEN, "ELEVENLABS_VOICE_ID", "Voice id", "elevenlabs.voiceId", "JBFqnCBsd6RMkjVDRZzb"),
  stringSetting(ELEVEN, "ELEVENLABS_MODEL_ID", "Model", "elevenlabs.modelId", "eleven_v4"),
  numberSetting(ELEVEN, "ELEVENLABS_SPEED", "Speed", "elevenlabs.speed", "1.15"),
  stringSetting("Bluesky", "BLUESKY_IDENTIFIER", "Handle", "bluesky.identifier"),
  secretSetting("Bluesky", "BLUESKY_APP_PASSWORD", "App password", "bluesky.appPassword"),
  stringSetting("Bluesky", "BLUESKY_PDS_URL", "PDS URL", "bluesky.pdsUrl"),
  stringSetting("Bluesky", "BLUESKY_PUBLIC_URL", "Public AppView URL", "bluesky.publicUrl", "https://public.api.bsky.app"),
];
export const SETTING_DEFINITIONS: SettingDefinition[] = SETTING_SPECS.map(({ path, ...spec }) => ({
  ...spec,
  apply: (config, value) => {
    const parsed = parseSetting(spec, value);
    // A cleared or malformed JSON value must not blank the config default
    // (applyAll restores the base config before every pass).
    if (parsed === undefined && spec.kind === "json") return;
    setPath(config, path, parsed);
  },
}));
function parseSetting(
  spec: Pick<SettingSpec, "kind" | "default">,
  value: string | undefined,
): unknown {
  if (spec.kind === "number") return numberOr(value, Number(spec.default ?? 0));
  if (spec.kind === "json") {
    if (!value) return undefined;
    try {
      return JSON.parse(value);
    } catch {
      // Validation rejects malformed values before they are stored; a
      // hand-edited database value must not crash the boot.
      return undefined;
    }
  }
  return optionalText(value) ?? spec.default;
}
function setPath(target: object, path: string, value: unknown): void {
  const parts = path.split(".");
  const last = parts.pop();
  if (!last) return;
  let node = target as Record<string, unknown>;
  for (const part of parts) node = node[part] as Record<string, unknown>;
  node[last] = value;
}
function migrateLegacyLlmSettings(kv: KeyValueStore): void {
  if (!kv.get(`${DB_PREFIX}LLM_PROVIDERS`)) {
    const apiKey =
      kv.get(`${DB_PREFIX}LLM_API_KEY`) ?? kv.get(`${DB_PREFIX}OPENCODE_API_KEY`);
    const baseUrl = kv.get(`${DB_PREFIX}LLM_BASE_URL`);
    const model = kv.get(`${DB_PREFIX}LLM_MODEL`);
    if (apiKey || baseUrl || model) {
      const connection: LlmConnection = {
        id: crypto.randomUUID(),
        provider: "opencode",
        baseUrl: baseUrl ?? LLM_PROVIDER_PRESETS.opencode.defaultBaseUrl,
        model: model ?? LLM_PROVIDER_PRESETS.opencode.defaultModel,
        ...(apiKey ? { apiKey } : {}),
      };
      kv.set(`${DB_PREFIX}LLM_PROVIDERS`, JSON.stringify([connection]));
      kv.set(`${DB_PREFIX}LLM_PROVIDER`, connection.id);
    }
  }
  for (const key of ["OPENCODE_API_KEY", "LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"]) {
    kv.delete(`${DB_PREFIX}${key}`);
  }
}
export class SettingsService {
  onReload: (() => void) | null = null;
  private readonly base: AppConfig;
  constructor(private readonly options: SettingsServiceOptions) {
    this.base = structuredClone(options.config);
    migrateLegacyLlmSettings(options.kv);
  }
  list(): SettingInfo[] {
    return SETTING_DEFINITIONS.map((definition) => this.info(definition));
  }
  set(key: string, value: unknown): SettingInfo {
    const definition = this.definition(key);
    this.store(definition, value);
    return this.changed(definition);
  }
  clear(key: string): SettingInfo {
    const definition = this.definition(key);
    this.options.kv.delete(DB_PREFIX + definition.key);
    return this.changed(definition);
  }
  exportStored(): StoredSetting[] {
    const entries: StoredSetting[] = [];
    for (const definition of SETTING_DEFINITIONS) {
      const value = this.options.kv.get(DB_PREFIX + definition.key);
      if (value !== null && value !== "") entries.push({ key: definition.key, value });
    }
    return entries;
  }
  importStored(entries: unknown): number {
    if (!Array.isArray(entries)) return 0;
    const applied: SettingDefinition[] = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const record = entry as Record<string, unknown>;
      if (typeof record.key !== "string" || typeof record.value !== "string") continue;
      const definition = SETTING_DEFINITIONS.find((candidate) => candidate.key === record.key);
      if (!definition) continue;
      this.store(definition, record.value);
      applied.push(definition);
    }
    if (applied.length === 0) return 0;
    this.applyAll();
    for (const definition of applied) this.emitUpdated(definition);
    this.onReload?.();
    return applied.length;
  }
  applyAll(): void {
    const config = this.options.config;
    Object.assign(config, structuredClone(this.base));
    for (const definition of SETTING_DEFINITIONS) {
      const { source, effective } = this.resolve(definition);
      // Defaults are already baked into the base config by loadConfig().
      if (source !== "default") definition.apply(config, effective);
    }
  }
  private store(definition: SettingDefinition, value: unknown): void {
    if (value !== undefined && value !== null && !["string", "number", "boolean"].includes(typeof value)) {
      throw new ValidationError(`"value" must be a string, number or boolean`);
    }
    const raw = typeof value === "string" ? value : value == null ? "" : String(value);
    const trimmed = raw.trim();
    if (trimmed === "") {
      this.options.kv.delete(DB_PREFIX + definition.key);
    } else {
      this.validate(definition, trimmed);
      this.options.kv.set(DB_PREFIX + definition.key, trimmed);
    }
  }
  private changed(definition: SettingDefinition): SettingInfo {
    this.applyAll();
    this.emitUpdated(definition);
    this.onReload?.();
    return this.info(definition);
  }
  private emitUpdated(definition: SettingDefinition): void {
    this.options.bus?.publish(
      "settings.updated",
      {
        key: definition.key,
        action: this.options.kv.get(DB_PREFIX + definition.key) ? "set" : "cleared",
      },
      { source: "settings" },
    );
  }
  private info(definition: SettingDefinition): SettingInfo {
    const { effective, source } = this.resolve(definition);
    const stored = this.options.kv.get(DB_PREFIX + definition.key);
    return {
      key: definition.key,
      group: definition.group,
      label: definition.label,
      kind: definition.kind,
      options: definition.options,
      defaultValue: definition.default,
      source,
      value: effective ?? null,
      configured: Boolean(effective),
      stored: stored !== null && stored !== "",
    };
  }
  private resolve(definition: SettingDefinition): { effective?: string; source: SettingSource } {
    // All settings are user-owned and stored in the account database; the
    // deployment environment only supplies boot-time defaults.
    const stored = this.options.kv.get(DB_PREFIX + definition.key);
    if (stored !== null && stored !== "") {
      return { effective: stored, source: "db" };
    }
    return { effective: definition.default, source: "default" };
  }
  private definition(key: string): SettingDefinition {
    const definition = SETTING_DEFINITIONS.find((entry) => entry.key === key);
    if (!definition) throw new ValidationError(`Unknown setting "${key}"`);
    return definition;
  }
  private validate(definition: SettingDefinition, value: string): void {
    switch (definition.kind) {
      case "number":
        if (!Number.isFinite(Number(value))) {
          throw new ValidationError(`"${definition.key}" must be a number`);
        }
        return;
      case "boolean":
        if (!["true", "false", "1", "0", "yes", "no", "on", "off"].includes(value.toLowerCase())) {
          throw new ValidationError(`"${definition.key}" must be true or false`);
        }
        return;
      case "enum":
        if (!definition.options?.includes(value)) {
          throw new ValidationError(
            `"${definition.key}" must be one of: ${definition.options?.join(", ")}`,
          );
        }
        return;
      case "json": {
        let parsed: unknown;
        try {
          parsed = JSON.parse(value);
        } catch {
          throw new ValidationError(`"${definition.key}" must be valid JSON`);
        }
        if (definition.validate && !definition.validate(parsed)) {
          throw new ValidationError(`"${definition.key}" is not valid`);
        }
        return;
      }
      default:
        return;
    }
  }
}
