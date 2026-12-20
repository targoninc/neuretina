export interface Connection {
  id: string;
  provider: string;
  baseUrl: string;
  model?: string;
  accountId?: string;
  apiKey?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}
export interface ConnectionPreset {
  label: string;
  defaultBaseUrl: string;
  defaultModel?: string;
  models?: string[];
  accountScoped?: boolean;
  endpointLabel?: string;
  apiKey?: boolean;
  oauth?: boolean;
}
export type ConnectionPresets = Record<string, ConnectionPreset>;
export function isConnection(value: unknown, presets: ConnectionPresets): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id.trim()) return false;
  if (typeof record.provider !== "string") return false;
  const preset = presets[record.provider];
  if (!preset) return false;
  if ((preset.models?.length ?? 0) > 0 && (typeof record.model !== "string" || !record.model.trim())) {
    return false;
  }
  if (typeof record.baseUrl !== "string" || !record.baseUrl.trim()) return false;
  if (record.apiKey !== undefined && typeof record.apiKey !== "string") return false;
  if (record.accountId !== undefined && typeof record.accountId !== "string") return false;
  if (record.accessToken !== undefined && typeof record.accessToken !== "string") return false;
  if (record.refreshToken !== undefined && typeof record.refreshToken !== "string") return false;
  if (record.expiresAt !== undefined && typeof record.expiresAt !== "number") return false;
  if (preset.accountScoped && (typeof record.accountId !== "string" || !record.accountId.trim())) {
    return false;
  }
  return true;
}
function normalize<T extends Connection>(record: Connection): T {
  return {
    id: record.id.trim(),
    provider: record.provider,
    baseUrl: record.baseUrl.trim(),
    ...(record.model ? { model: record.model.trim() } : {}),
    ...(record.accountId ? { accountId: record.accountId.trim() } : {}),
    ...(record.apiKey ? { apiKey: record.apiKey } : {}),
    ...(record.accessToken ? { accessToken: record.accessToken } : {}),
    ...(record.refreshToken ? { refreshToken: record.refreshToken } : {}),
    ...(typeof record.expiresAt === "number" ? { expiresAt: record.expiresAt } : {}),
  } as T;
}
function parseConnectionList<T extends Connection>(
  value: unknown,
  presets: ConnectionPresets,
  uniqueBy: "id" | "provider" | undefined,
  strict: boolean,
): T[] | undefined {
  if (!Array.isArray(value)) return strict ? undefined : [];
  const connections: T[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isConnection(entry, presets)) {
      if (strict) return undefined;
      continue;
    }
    const record = entry as Connection;
    const key = uniqueBy === "provider" ? record.provider : record.id.trim();
    if (uniqueBy && seen.has(key)) {
      if (strict) return undefined;
      continue;
    }
    seen.add(key);
    connections.push(normalize<T>(record));
  }
  return connections;
}
export function parseConnections<T extends Connection>(
  value: unknown,
  presets: ConnectionPresets,
  uniqueBy?: "id" | "provider",
): T[] | undefined {
  return parseConnectionList<T>(value, presets, uniqueBy, true);
}
export function filterConnections<T extends Connection>(
  value: unknown,
  presets: ConnectionPresets,
  uniqueBy?: "id" | "provider",
): T[] {
  return parseConnectionList<T>(value, presets, uniqueBy, false) ?? [];
}
export function activeConnection<T extends Connection>(
  connections: T[],
  selected?: string,
): T | undefined {
  const list = Array.isArray(connections) ? connections : [];
  return list.find((connection) => connection.id === selected) ?? list[0];
}
export function connectionLabel(connection: Connection, presets: ConnectionPresets): string {
  return `${presets[connection.provider]?.label ?? connection.provider} - ${connection.model ?? ""}`;
}
