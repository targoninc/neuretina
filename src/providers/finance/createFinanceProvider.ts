import {
  FINANCE_PROVIDER_PRESETS,
  type FinanceConnection,
} from "../../capabilities/finance/FinanceProviders.ts";
import { filterConnections } from "../../capabilities/connections.ts";
import type { FinanceProvider } from "../../capabilities/finance/FinanceProvider.ts";
import { PerplexityFinanceProvider } from "./PerplexityFinanceProvider.ts";
import { YahooFinanceProvider } from "./YahooFinanceProvider.ts";
import type { YahooOAuthClient, YahooTokens } from "./YahooOAuth.ts";

export interface FinanceProviderFactoryOptions {
  yahoo?: YahooOAuthClient & {
    /** Persists refreshed tokens on the stored connection. */
    onTokens?: (connectionId: string, tokens: YahooTokens) => void | Promise<void>;
  };
}

/** One provider per configured connection; malformed rows are skipped. */
export function createFinanceProviders(
  connections: FinanceConnection[],
  options: FinanceProviderFactoryOptions = {},
): FinanceProvider[] {
  return filterConnections<FinanceConnection>(
    connections,
    FINANCE_PROVIDER_PRESETS,
    "provider",
  ).map((connection) => createFinanceProvider(connection, options));
}

export function createFinanceProvider(
  connection: FinanceConnection,
  options: FinanceProviderFactoryOptions = {},
): FinanceProvider {
  switch (connection.provider) {
    case "perplexity":
      return new PerplexityFinanceProvider({
        apiKey: connection.apiKey,
        baseUrl: connection.baseUrl,
        ...(connection.model ? { model: connection.model } : {}),
      });
    case "yahoo": {
      const yahoo = options.yahoo;
      return new YahooFinanceProvider({
        baseUrl: connection.baseUrl,
        ...(yahoo?.clientId ? { clientId: yahoo.clientId } : {}),
        ...(yahoo?.clientSecret ? { clientSecret: yahoo.clientSecret } : {}),
        ...(yahoo?.redirectUri ? { redirectUri: yahoo.redirectUri } : {}),
        ...(connection.accessToken ? { accessToken: connection.accessToken } : {}),
        ...(connection.refreshToken ? { refreshToken: connection.refreshToken } : {}),
        ...(connection.expiresAt !== undefined ? { expiresAt: connection.expiresAt } : {}),
        ...(yahoo?.onTokens
          ? { onTokens: (tokens: YahooTokens) => yahoo.onTokens!(connection.id, tokens) }
          : {}),
      });
    }
  }
}
