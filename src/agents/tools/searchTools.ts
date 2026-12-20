import type { SearchProvider } from "../../capabilities/search/SearchProvider.ts";
import { SearchTool, type SearchToolOptions } from "./SearchTool.ts";
export interface SearchToolDefaults {
  limit: number;
  recency?: SearchToolOptions["defaultRecency"];
  language?: string;
  domains?: string[];
  description?: string;
  fallback?: SearchProvider;
}
export function createWebSearchTools(
  providers: SearchProvider[],
  defaults: SearchToolDefaults,
): SearchTool[] {
  return providers.map(
    (provider) =>
      new SearchTool({
        provider,
        toolName: `search.${provider.name}`,
        defaultLimit: defaults.limit,
        defaultRecency: defaults.recency,
        defaultLanguage: defaults.language,
        domains: defaults.domains,
        ...(defaults.description ? { description: defaults.description } : {}),
        ...(defaults.fallback ? { fallback: defaults.fallback } : {}),
      }),
  );
}
export function createNewsSearchTool(
  provider: SearchProvider,
  defaults: Pick<SearchToolDefaults, "limit" | "recency" | "language" | "domains">,
): SearchTool {
  return new SearchTool({
    provider,
    toolName: "search.news",
    description:
      "Search recent news coverage across major outlets. Keyless fallback for when a web-search provider is unavailable.",
    defaultLimit: defaults.limit,
    defaultRecency: defaults.recency,
    defaultLanguage: defaults.language,
    domains: defaults.domains,
  });
}
export function createSocialSearchTool(
  provider: SearchProvider,
  defaults: Pick<SearchToolDefaults, "limit" | "recency">,
): SearchTool {
  return new SearchTool({
    provider,
    toolName: "search.bluesky",
    defaultLimit: defaults.limit,
    defaultRecency: defaults.recency,
  });
}
