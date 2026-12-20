import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import type { Kernel } from "../src/kernel/Kernel.ts";
import { createTestKernel, testConfig } from "./support.ts";

const realFetch = globalThis.fetch.bind(globalThis);

describe("Yahoo OAuth redirect", () => {
  let kernel: Kernel;
  let base: string;

  beforeAll(async () => {
    kernel = await createTestKernel({
      config: testConfig({
        YAHOO_CLIENT_ID: "client-id",
        YAHOO_CLIENT_SECRET: "client-secret",
      }),
    });
    base = `http://127.0.0.1:${kernel.api.port}`;
    kernel.settings.set(
      "FINANCE_PROVIDERS",
      JSON.stringify([
        { id: "yahoo-1", provider: "yahoo", baseUrl: "https://query1.finance.yahoo.com" },
      ]),
    );
  });

  afterAll(async () => {
    await kernel.shutdown();
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("redirects to Yahoo with the neuretina.net callback and stores returned tokens", async () => {
    const started = await fetch(`${base}/redirect/yahoo?id=yahoo-1`, { redirect: "manual" });
    expect(started.status).toBe(302);
    const authorize = new URL(started.headers.get("location") ?? "");
    expect(authorize.searchParams.get("client_id")).toBe("client-id");
    expect(authorize.searchParams.get("redirect_uri")).toBe(
      "https://neuretina.net/redirect/yahoo",
    );
    const state = authorize.searchParams.get("state");
    expect(state).toBeTruthy();

    let tokenBody = "";
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input) === "https://api.login.yahoo.com/oauth2/get_token") {
        tokenBody = String(init?.body);
        return Response.json({
          access_token: "access-1",
          refresh_token: "refresh-1",
          expires_in: 3600,
        });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const callback = await fetch(
      `${base}/redirect/yahoo?code=code-1&state=${encodeURIComponent(state ?? "")}`,
      { redirect: "manual" },
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/settings?yahoo=connected");
    expect(tokenBody).toContain("code=code-1");

    const stored = kernel.settings
      .list()
      .find((setting) => setting.key === "FINANCE_PROVIDERS")?.value;
    const connections = JSON.parse(stored ?? "[]") as Array<Record<string, unknown>>;
    expect(connections[0]).toMatchObject({
      id: "yahoo-1",
      provider: "yahoo",
      accessToken: "access-1",
      refreshToken: "refresh-1",
    });
    expect(typeof connections[0]?.expiresAt).toBe("number");
  });

  test("rejects an unknown OAuth state", async () => {
    const response = await fetch(`${base}/redirect/yahoo?code=code-1&state=unknown`, {
      redirect: "manual",
    });
    expect(response.status).toBe(400);
  });
});
