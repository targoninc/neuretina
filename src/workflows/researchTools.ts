import type { Tool } from "../agents/Tool.ts";
import {
  createNewsSearchTool,
  createSocialSearchTool,
  createWebSearchTools,
} from "../agents/tools/searchTools.ts";
import { ReportSearchTool } from "../agents/tools/ReportSearchTool.ts";
import { SearchTool } from "../agents/tools/SearchTool.ts";
import { WebFetchTool } from "../agents/tools/WebFetchTool.ts";
import type { SearchProvider, SearchRecency } from "../capabilities/search/SearchProvider.ts";
import { NewsSearchProvider } from "../providers/search/NewsSearchProvider.ts";
import type { ReportStore } from "../domain/reports/ReportRepository.ts";
export interface ResearchToolDefaults {
  resultsPerProvider: number;
  recency: SearchRecency;
  language: string;
  searchDomains: string[];
}
export interface ResearchToolDeps {
  webSearch: SearchProvider;
  searchProviders?: SearchProvider[];
  socialSearch: SearchProvider;
  fallbackSearch?: SearchProvider;
  reports: ReportStore;
  defaults: ResearchToolDefaults;
}
export function createResearchTools(
  deps: ResearchToolDeps,
  options: {
    contextId?: string;
    wikipedia?: boolean;
    extra?: Tool[];
    language?: string;
  } = {},
): Tool[] {
  const providers =
    deps.searchProviders && deps.searchProviders.length > 0
      ? deps.searchProviders
      : [deps.webSearch];
  const { defaults } = deps;
  const language = options.language ?? defaults.language;
  const news =
    deps.fallbackSearch ??
    new NewsSearchProvider({
      defaultLimit: defaults.resultsPerProvider,
      language,
    });
  return [
    ...(options.wikipedia
      ? [
          new SearchTool({
            provider: deps.webSearch,
            toolName: "search.wikipedia",
            description:
              "Search Wikipedia (all language editions) for background, definitions and context.",
            domains: ["wikipedia.org"],
            allowScope: false,
            defaultLimit: 5,
          }),
        ]
      : []),
    ...createWebSearchTools(providers, {
      limit: defaults.resultsPerProvider,
      recency: defaults.recency,
      language,
      domains: defaults.searchDomains,
      fallback: news,
    }),
    createNewsSearchTool(news, {
      limit: defaults.resultsPerProvider,
      recency: defaults.recency,
      language,
      domains: defaults.searchDomains,
    }),
    new WebFetchTool(),
    createSocialSearchTool(deps.socialSearch, {
      limit: defaults.resultsPerProvider,
      recency: defaults.recency,
    }),
    new ReportSearchTool(deps.reports, options.contextId),
    ...(options.extra ?? []),
  ];
}
