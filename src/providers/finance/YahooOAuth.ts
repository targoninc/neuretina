import { ConfigurationError, ProviderError } from "../../core/errors.ts";
import { requestJson } from "../../infra/http/request.ts";
export const YAHOO_REDIRECT_URI = "https://neuretina.net/redirect/yahoo";
const YAHOO_AUTH_URL = "https://api.login.yahoo.com/oauth2/request_auth";
const YAHOO_TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token";
export interface YahooTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}
export interface YahooOAuthClient {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}
interface YahooTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}
export function withYahooTokens<
  T extends { accessToken?: string; refreshToken?: string; expiresAt?: number },
>(connection: T, tokens: YahooTokens): T {
  return {
    ...connection,
    accessToken: tokens.accessToken,
    ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
    expiresAt: tokens.expiresAt,
  };
}
export function yahooAuthorizeUrl(clientId: string, state: string, redirectUri = YAHOO_REDIRECT_URI): string {
  const url = new URL(YAHOO_AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  url.searchParams.set("language", "en-us");
  return url.toString();
}
export async function exchangeYahooCode(
  client: YahooOAuthClient,
  code: string,
): Promise<YahooTokens> {
  const response = await tokenRequest(client, {
    grant_type: "authorization_code",
    code,
  });
  return toTokens(response);
}
export async function refreshYahooTokens(
  client: YahooOAuthClient,
  refreshToken: string,
): Promise<YahooTokens> {
  const response = await tokenRequest(client, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return { ...toTokens(response), refreshToken: response.refresh_token ?? refreshToken };
}
async function tokenRequest(
  client: YahooOAuthClient,
  params: Record<string, string>,
): Promise<YahooTokenResponse> {
  if (!client.clientId || !client.clientSecret) {
    throw new ConfigurationError(
      "Yahoo OAuth is not configured: set YAHOO_CLIENT_ID and YAHOO_CLIENT_SECRET.",
    );
  }
  const redirectUri = client.redirectUri ?? YAHOO_REDIRECT_URI;
  const response = await requestJson<YahooTokenResponse>("yahoo", YAHOO_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({ ...params, redirect_uri: redirectUri }).toString(),
  });
  if (!response.access_token) {
    throw new ProviderError("yahoo", "OAuth token response did not include an access token");
  }
  return response;
}
function toTokens(response: YahooTokenResponse): YahooTokens {
  const expiresIn = typeof response.expires_in === "number" ? response.expires_in : 3600;
  return {
    accessToken: response.access_token!,
    ...(response.refresh_token ? { refreshToken: response.refresh_token } : {}),
    expiresAt: Date.now() + expiresIn * 1000,
  };
}