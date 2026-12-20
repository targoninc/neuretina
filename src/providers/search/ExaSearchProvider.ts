import { ConfigurationError } from "../../core/errors.ts";
import { requestJson } from "../../infra/http/request.ts";
import { hostnameOf, recencySinceIso } from "./searchSupport.ts";
import type {
  SearchProvider,
  SearchQuery,
  SearchRecency,
  SearchResponse,
  SearchResult,
} from "../../capabilities/search/SearchProvider.ts";
interface ExaSearchResponse {
  results?: Array<{
    title?: string | null;
    url?: string | null;
    publishedDate?: string | null;
    author?: string | null;
    text?: string | null;
    highlights?: string[] | null;
  }>;
}
export interface ExaSearchOptions {
  apiKey?: string;
  baseUrl: string;
  defaultLimit?: number;
}
export class ExaSearchProvider implements SearchProvider {
  readonly name = "exa";
  readonly kind = "web" as const;
  constructor(private readonly options: ExaSearchOptions) {}
  async verify(): Promise<string> {
    if (!this.options.apiKey) {
      throw new ConfigurationError("The Exa search connection has no API key.");
    }
    const response = await requestJson<ExaSearchResponse>(
      this.name,
      `${this.options.baseUrl}/search`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ query: "neuretina startup check", numResults: 1, type: "fast" }),
      },
    );
    return `reachable, ${response.results?.length ?? 0} result(s)`;
  }
  async search(query: SearchQuery): Promise<SearchResponse> {
    if (!this.options.apiKey) {
      throw new ConfigurationError("The Exa search connection has no API key.");
    }
    const payload: Record<string, unknown> = {
      query: query.query,
      numResults: query.limit ?? this.options.defaultLimit ?? 10,
      type: "auto",
      contents: { text: { maxCharacters: 1000 } },
    };
    const since = recencySinceIso(query.recency);
    if (since) payload.startPublishedDate = since;
    // Exa takes exact domains only (no TLDs, paths or wildcards).
    const domains = (query.domains ?? []).filter(
      (domain) => !domain.startsWith(".") && !domain.includes("/"),
    );
    if (domains.length > 0) payload.includeDomains = domains.slice(0, 20);
    const response = await requestJson<ExaSearchResponse>(
      this.name,
      `${this.options.baseUrl}/search`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(payload),
      },
    );
    const results: SearchResult[] = (response.results ?? [])
      .map((item) => ({
        title: item.title ?? item.url ?? "",
        url: item.url ?? "",
        snippet: item.text?.trim() || item.highlights?.[0] || "",
        publishedAt: item.publishedDate ?? undefined,
        source: hostnameOf(item.url ?? ""),
        ...(item.author ? { meta: { author: item.author } } : {}),
      }))
      .filter((result) => result.url.length > 0);
    return { query: query.query, provider: this.name, kind: this.kind, results };
  }
  private headers(): Record<string, string> {
    return { "x-api-key": this.options.apiKey ?? "", "Content-Type": "application/json" };
  }
}
