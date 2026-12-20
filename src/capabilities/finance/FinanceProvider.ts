import type { SearchResult } from "../search/SearchProvider.ts";
export interface FinanceQuery {
  question: string;
  maxAnswerTokens?: number;
}
export interface FinanceDataItem {
  category: string;
  tickers: string[];
  content: string;
  sources: string[];
}
export interface FinanceUsage {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}
export interface FinanceResponse {
  question: string;
  provider: string;
  answer: string;
  data: FinanceDataItem[];
  results: SearchResult[];
  usage?: FinanceUsage;
}
export interface FinanceProvider {
  readonly name: string;
  lookup(query: FinanceQuery): Promise<FinanceResponse>;
}
