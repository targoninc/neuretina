export const MAX_STATUS_STRING_CHARS = 20_000;
export const MAX_STATUS_ARRAY_ITEMS = 100;
export function toolInputDetail(args: unknown): string {
  return stringify({ input: clipDetail(args ?? {}) });
}
export function toolResultDetail(args: unknown, result?: unknown, error?: string): string {
  const payload =
    error !== undefined
      ? { input: args ?? {}, error }
      : { input: args ?? {}, output: result ?? null };
  return stringify(clipDetail(payload));
}
function stringify(value: unknown): string {
  try {
    const text = JSON.stringify(value, null, 2);
    return text === undefined ? String(value) : text;
  } catch {
    return JSON.stringify({ error: "detail was not JSON-serializable" });
  }
}
function clipDetail(value: unknown): unknown {
  if (typeof value === "string") {
    return value.length > MAX_STATUS_STRING_CHARS
      ? `${value.slice(0, MAX_STATUS_STRING_CHARS)}…[truncated]`
      : value;
  }
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_STATUS_ARRAY_ITEMS).map(clipDetail);
    if (value.length > MAX_STATUS_ARRAY_ITEMS) {
      items.push(`… ${value.length - MAX_STATUS_ARRAY_ITEMS} more`);
    }
    return items;
  }
  if (value && typeof value === "object") {
    const clipped: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) clipped[key] = clipDetail(entry);
    return clipped;
  }
  return value;
}
