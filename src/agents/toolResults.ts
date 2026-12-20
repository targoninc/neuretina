import type { SearchMedia } from "../capabilities/search/SearchProvider.ts";
export interface ToolResultSource {
  title: string;
  url: string;
  snippet: string;
  source: string;
  provider: string;
  media?: SearchMedia[];
}
interface ToolResultPayload {
  results?: unknown;
  provider?: unknown;
  queries?: unknown;
}
export function searchResultsFromTool(result: unknown, fallbackProvider: string): ToolResultSource[] {
  if (!result || typeof result !== "object") return [];
  const response = result as ToolResultPayload;
  if (!Array.isArray(response.results)) return [];
  const provider = typeof response.provider === "string" ? response.provider : fallbackProvider;
  const results: ToolResultSource[] = [];
  for (const item of response.results) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (typeof record.url !== "string" || !record.url) continue;
    const media = Array.isArray(record.media) ? (record.media as SearchMedia[]) : undefined;
    results.push({
      title: typeof record.title === "string" && record.title ? record.title : record.url,
      url: record.url,
      snippet: typeof record.snippet === "string" ? record.snippet.trim() : "",
      source: typeof record.source === "string" ? record.source : provider,
      provider: typeof record.provider === "string" ? record.provider : provider,
      ...(media && media.length > 0 ? { media } : {}),
    });
  }
  return results;
}
export function queriesFromTool(args: Record<string, unknown>, result?: unknown): string[] {
  const queries: string[] = [];
  const query = args.query ?? args.question;
  if (typeof query === "string" && query.trim()) queries.push(query.trim());
  // Code mode reports the queries made inside the sandbox.
  const recorded = (result as { queries?: unknown } | undefined)?.queries;
  if (Array.isArray(recorded)) {
    for (const item of recorded) {
      if (typeof item === "string" && item.trim()) queries.push(item.trim());
    }
  }
  return queries;
}
