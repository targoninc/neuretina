import { afterEach, describe, expect, spyOn, test } from "bun:test";
import {
  exchangeYahooCode,
  refreshYahooTokens,
  YAHOO_REDIRECT_URI,
  yahooAuthorizeUrl,
} from "../src/providers/finance/YahooOAuth.ts";

const fetchSpy = spyOn(globalThis, "fetch");

afterEach(() => {
  fetchSpy.mockReset();
});

describe("Yahoo OAuth", () => {
  test("builds the authorize URL with the fixed redirect URI", () => {
    const url = new URL(yahooAuthorizeUrl("client-id", "state-1"));

    expect(url.origin).toBe("https://api.login.yahoo.com");
    expect(url.pathname).toBe("/oauth2/request_auth");
    expect(url.searchParams.get("client_id")).toBe("client-id");
    expect(url.searchParams.get("redirect_uri")).toBe("https://neuretina.net/redirect/yahoo");
    expect(url.searchParams.get("redirect_uri")).toBe(YAHOO_REDIRECT_URI);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("state-1");
  });

  test("exchanges an authorization code with client credentials and the redirect URI", async () => {
    let request: { url: string; init?: RequestInit } = { url: "" };
    fetchSpy.mockImplementation((async (input: string | URL | Request, init?: RequestInit) => {
      request = { url: String(input), ...(init ? { init } : {}) };
      return Response.json({
        access_token: "access-1",
        refresh_token: "refresh-1",
        expires_in: 3600,
      });
    }) as unknown as typeof fetch);

    const tokens = await exchangeYahooCode(
      { clientId: "client-id", clientSecret: "client-secret" },
      "code-1",
    );

    expect(request.url).toBe("https://api.login.yahoo.com/oauth2/get_token");
    expect(request.init?.method).toBe("POST");
    const headers = request.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from("client-id:client-secret").toString("base64")}`,
    );
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(String(request.init?.body)).toBe(
      "grant_type=authorization_code&code=code-1&redirect_uri=https%3A%2F%2Fneuretina.net%2Fredirect%2Fyahoo",
    );
    expect(tokens.accessToken).toBe("access-1");
    expect(tokens.refreshToken).toBe("refresh-1");
    expect(tokens.expiresAt).toBeGreaterThan(Date.now());
  });

  test("refreshes tokens and keeps the old refresh token when none is returned", async () => {
    fetchSpy.mockImplementation((async () =>
      Response.json({ access_token: "access-2", expires_in: 1800 })) as unknown as typeof fetch);

    const tokens = await refreshYahooTokens(
      { clientId: "client-id", clientSecret: "client-secret" },
      "refresh-old",
    );

    expect(tokens).toMatchObject({ accessToken: "access-2", refreshToken: "refresh-old" });
  });
});
