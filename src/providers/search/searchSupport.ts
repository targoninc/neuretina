import type { SearchRecency } from "../../capabilities/search/SearchProvider.ts";
export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "web";
  }
}
const RECENCY_DAYS: Record<SearchRecency, number> = {
  hour: 1,
  day: 1,
  "3days": 3,
  week: 7,
  month: 30,
  year: 365,
};
export const RECENCY_LABELS: Record<SearchRecency, string> = {
  hour: "hour",
  day: "day",
  "3days": "3 days",
  week: "week",
  month: "month",
  year: "year",
};
export const RECENCY_GOOGLE: Record<SearchRecency, string> = {
  hour: "1h",
  day: "1d",
  "3days": "3d",
  week: "7d",
  month: "30d",
  year: "1y",
};
export function recencySinceIso(
  recency: SearchRecency | undefined,
  now = Date.now(),
): string | undefined {
  if (!recency) return undefined;
  return new Date(now - RECENCY_DAYS[recency] * 24 * 60 * 60 * 1000).toISOString();
}
