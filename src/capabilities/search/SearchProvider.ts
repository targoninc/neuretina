export type SearchKind = "web" | "social" | "news";
export type SearchRecency = "hour" | "day" | "3days" | "week" | "month" | "year";
export interface SearchMedia {
  type: "image" | "video";
  thumbUrl: string;
  fullUrl: string;
  alt?: string;
  width?: number;
  height?: number;
}
export interface SearchQuery {
  query: string;
  limit?: number;
  recency?: SearchRecency;
  language?: string;
  sort?: "relevance" | "latest";
  domains?: string[];
}
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  source: string;
  meta?: Record<string, unknown>;
  media?: SearchMedia[];
}
export interface SearchResponse {
  query: string;
  provider: string;
  kind: SearchKind;
  results: SearchResult[];
  usage?: {
    costUsd?: number;
  };
}
export interface SearchProvider {
  readonly name: string;
  readonly kind: SearchKind;
  search(query: SearchQuery): Promise<SearchResponse>;
}
