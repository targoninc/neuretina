import { join, normalize, resolve } from "node:path";
import type { AppConfig } from "../config/env.ts";
import type { AuthService, AuthSession } from "../auth/AuthService.ts";
import { RateLimiter } from "../auth/RateLimiter.ts";
import { AppError, NotFoundError, ValidationError, errorMessage } from "../core/errors.ts";
import type { EventBus } from "../core/events/EventBus.ts";
import type { Logger } from "../core/logger.ts";
import type { CommandRouter } from "../core/commands/CommandRouter.ts";
import type { StatusHub } from "../core/status/StatusHub.ts";
import type { Report } from "../domain/reports/ReportRepository.ts";
import type { Artifact } from "../domain/artifacts/ArtifactRepository.ts";
import type { TimelineEvent } from "../domain/events/EventRepository.ts";
export interface ApiDeps {
  config: AppConfig;
  auth: AuthService;
  logger: Logger;
  bus: EventBus;
  adminUser: string;
  runtimeFor(username: string): ApiRuntime;
  sharedReport(token: string): SharedReportResult | null;
}
export interface SharedTimeline {
  artifact: Artifact;
  events: TimelineEvent[];
}
export interface SharedReportResult {
  report: Report;
  audio(): { audio: Uint8Array; mimeType: string } | null;
  timeline(): SharedTimeline | null;
}
export interface ApiRuntime {
  user: string;
  bus: EventBus;
  commands: CommandRouter;
  statuses: StatusHub;
  logger: Logger;
}
export interface ApiServer {
  port: number;
  stop(): void;
}
export interface InboundMessage {
  type?: unknown;
  payload?: unknown;
  correlationId?: unknown;
}
interface WsData {
  user: string;
  token?: string;
  unauthorized?: boolean;
}
interface WsRequest {
  id?: unknown;
  type?: unknown;
  payload?: unknown;
  correlationId?: unknown;
}
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const SESSION_COOKIE = "neuretina_session";
const LOGIN_RATE_LIMIT_PER_MINUTE = 5;
const LOGIN_RATE_WINDOW_MS = 60_000;
const WS_KEEPALIVE_MS = 30_000;
const OAUTH_STATE_TTL_MS = 10 * 60_000;
interface OAuthState {
  user: string;
  connectionId: string;
  expiresAt: number;
}
export function createApiServer(deps: ApiDeps): ApiServer {
  const log = deps.logger.child("api");
  const loginLimiter = new RateLimiter(LOGIN_RATE_LIMIT_PER_MINUTE, LOGIN_RATE_WINDOW_MS);
  const socketCleanups = new Map<Bun.ServerWebSocket<WsData>, () => void>();
  const oauthStates = new Map<string, OAuthState>();
  const server = Bun.serve<WsData>({
    port: deps.config.port,
    hostname: "0.0.0.0",
    maxRequestBodySize: 32 * 1024 * 1024,
    routes: {
      // The login endpoints themselves stay reachable without a session.
      "/api/auth/status": {
        GET: (request: Bun.BunRequest<"/api/auth/status">) =>
          jsonResponse(deps.auth.status(readCookie(request, SESSION_COOKIE))),
      },
      "/api/auth/login": {
        POST: (request: Bun.BunRequest<"/api/auth/login">, server: Bun.Server<WsData>) =>
          handleLogin(request, server, deps, loginLimiter),
      },
      "/api/auth/logout": {
        POST: (request: Bun.BunRequest<"/api/auth/logout">) => handleLogout(request, deps),
      },
      // Anonymous, read-only report access: the token in a delivery link is
      // the only credential, so these stay outside the session guard.
      "/api/share/report/:token": {
        GET: (request: Bun.BunRequest<"/api/share/report/:token">) =>
          handleSharedReport(request, deps),
      },
      "/api/share/report/:token/audio": {
        GET: (request: Bun.BunRequest<"/api/share/report/:token/audio">) =>
          handleSharedReportAudio(request, deps),
      },
      // Yahoo OAuth: start with ?id=<connectionId>, Yahoo redirects back with
      // ?code=…&state=… (the URL is YAHOO_REDIRECT_URI).
      "/redirect/yahoo": {
        GET: (request: Bun.BunRequest<"/redirect/yahoo">) =>
          handleYahooOAuth(request, deps, oauthStates),
      },
      "/api/webhook": {
        // The bare probe stays public: it is the container healthcheck and
        // only advertises the service, while POSTs run commands.
        GET: () =>
          jsonResponse({
            ok: true,
            service: "neuretina",
            auth: deps.auth.enabled ? "required" : "open",
            ingress: "POST a message { type, payload?, correlationId? } to this path",
            commands: deps.runtimeFor(deps.adminUser).commands.list(),
          }),
        POST: (request: Bun.BunRequest<"/api/webhook">) => {
          const runtime = requestRuntime(request, deps);
          if (!runtime) return unauthorized();
          return processMessage(request, runtime);
        },
      },
      // The one WebSocket: server pushes (status feed, events) and client
      // requests (`{ id, type, payload }` frames) travel over it, so the UI
      // never calls HTTP command endpoints. Without a session the socket is
      // still upgraded so the client receives a proper UNAUTHORIZED frame.
      "/api/ws": (request: Bun.BunRequest<"/api/ws">, server: Bun.Server<WsData>) => {
        const runtime = requestRuntime(request, deps);
        const token = deps.auth.enabled ? readCookie(request, SESSION_COOKIE) : undefined;
        const data: WsData = runtime
          ? { user: runtime.user, token }
          : { user: deps.adminUser, unauthorized: true };
        if (server.upgrade(request, { data })) return undefined;
        return jsonResponse({ error: "WebSocket upgrade required" }, 426);
      },
      "/api/*": () => jsonResponse({ error: "Not found" }, 404),
      "/*": (request: Request) => serveWeb(request, deps.config.webDist),
    },
    websocket: {
      // Bun closes idle sockets after 120s by default, but status pushes can
      // be minutes apart; disable that timeout and keep the connection warm
      // with pings so proxies do not drop it either.
      idleTimeout: 0,
      // Command payloads can carry settings bundles and artifact payloads,
      // mirroring the HTTP body limit.
      maxPayloadLength: 32 * 1024 * 1024,
      open(ws) {
        if (ws.data.unauthorized) {
          sendSocketError(ws, undefined, "Authentication required", "UNAUTHORIZED");
          ws.close(4401, "Authentication required");
          return;
        }
        const runtime = deps.runtimeFor(ws.data.user);
        const cleanups = [
          runtime.statuses.subscribe((message) => sendSocket(ws, message)),
          // Every persisted domain event is pushed live, so the UI's event feed
          // streams over this socket instead of polling an HTTP endpoint.
          runtime.bus.subscribe("*", (event) => sendSocket(ws, { type: "event", event })),
        ];
        const keepAlive = setInterval(() => {
          try {
            ws.ping();
          } catch {
            // The close handler owns the cleanup.
          }
        }, WS_KEEPALIVE_MS);
        socketCleanups.set(ws, () => {
          clearInterval(keepAlive);
          for (const cleanup of cleanups) cleanup();
        });
        sendSocket(ws, runtime.statuses.snapshotMessage());
      },
      close(ws) {
        socketCleanups.get(ws)?.();
        socketCleanups.delete(ws);
      },
      async message(ws, raw) {
        // Sessions can expire mid-connection; re-verify before every request.
        if (deps.auth.enabled) {
          const session = deps.auth.verify(ws.data.token);
          if (!session || session.subject !== ws.data.user) {
            sendSocketError(ws, undefined, "Authentication required", "UNAUTHORIZED");
            ws.close(4401, "Authentication required");
            return;
          }
        }
        const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
        await handleSocketMessage(ws, deps.runtimeFor(ws.data.user), text);
      },
    },
    fetch: (request: Request) => serveWeb(request, deps.config.webDist),
    error(error: Error) {
      return errorResponse(error);
    },
  });
  log.info("webhook gateway listening", { port: server.port ?? deps.config.port });
  return {
    port: server.port ?? deps.config.port,
    stop: () => {
      for (const cleanup of socketCleanups.values()) cleanup();
      socketCleanups.clear();
      server.stop(true);
    },
  };
}
function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      const value = part.slice(separator + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}
function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0]?.trim() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}
function sessionCookieHeader(token: string, maxAgeSeconds: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${
    secure ? "; Secure" : ""
  }`;
}
function clearSessionCookieHeader(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${
    secure ? "; Secure" : ""
  }`;
}
function currentSession(request: Request, deps: ApiDeps): AuthSession | null {
  return deps.auth.verify(readCookie(request, SESSION_COOKIE));
}
function unauthorized(): Response {
  return jsonResponse({ ok: false, error: "Authentication required", code: "UNAUTHORIZED" }, 401);
}
function requestRuntime(request: Request, deps: ApiDeps): ApiRuntime | null {
  if (!deps.auth.enabled) return deps.runtimeFor(deps.adminUser);
  const session = currentSession(request, deps);
  if (!session) return null;
  return deps.runtimeFor(session.subject);
}
async function handleLogin(
  request: Request,
  server: Bun.Server<WsData>,
  deps: ApiDeps,
  loginLimiter: RateLimiter,
): Promise<Response> {
  const key = server.requestIP(request)?.address ?? "unknown";
  const rate = loginLimiter.take(key);
  if (!rate.allowed) {
    return jsonResponse(
      { ok: false, error: "Too many requests; try again shortly", code: "TOO_MANY_REQUESTS" },
      429,
      { "Retry-After": String(Math.ceil(rate.retryAfterMs / 1000)) },
    );
  }
  if (deps.auth.blocked(key)) {
    return jsonResponse(
      { ok: false, error: "Too many attempts; try again later", code: "TOO_MANY_ATTEMPTS" },
      429,
    );
  }
  const body = await readJson<{ method?: unknown; password?: unknown }>(request);
  const method = typeof body.method === "string" ? body.method : undefined;
  const result = deps.auth.login(method, body as Record<string, unknown>);
  if (!result) {
    deps.auth.recordFailure(key);
    deps.bus.publish("auth.login.failed", { method: method ?? "password" }, { source: "auth" });
    return jsonResponse({ ok: false, error: "Invalid credentials", code: "UNAUTHORIZED" }, 401);
  }
  deps.auth.clearFailures(key);
  deps.bus.publish(
    "auth.login",
    { method: result.session.method, subject: result.session.subject },
    { source: "auth" },
  );
  return jsonResponse(
    {
      ok: true,
      method: result.session.method,
      subject: result.session.subject,
      expiresAt: result.session.expiresAt,
    },
    200,
    {
      "Set-Cookie": sessionCookieHeader(
        result.token,
        result.maxAgeSeconds,
        isSecureRequest(request),
      ),
    },
  );
}
function handleLogout(request: Request, deps: ApiDeps): Response {
  const session = currentSession(request, deps);
  if (session) {
    deps.bus.publish(
      "auth.logout",
      { method: session.method, subject: session.subject },
      { source: "auth" },
    );
  }
  return jsonResponse({ ok: true }, 200, {
    "Set-Cookie": clearSessionCookieHeader(isSecureRequest(request)),
  });
}
async function handleYahooOAuth(
  request: Request,
  deps: ApiDeps,
  states: Map<string, OAuthState>,
): Promise<Response> {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectResponse(`/settings?yahoo=error`);
  }
  const runtime = requestRuntime(request, deps);
  if (!runtime) return unauthorized();
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (code && state) {
    const pending = states.get(state);
    states.delete(state);
    if (!pending || pending.expiresAt < Date.now() || pending.user !== runtime.user) {
      return jsonResponse({ ok: false, error: "Invalid or expired OAuth state" }, 400);
    }
    await runtime.commands.execute(
      "finance.yahoo.oauth.callback",
      { id: pending.connectionId, code },
      crypto.randomUUID(),
      { source: "oauth" },
    );
    return redirectResponse("/settings?yahoo=connected");
  }
  const id = url.searchParams.get("id");
  if (!id) return jsonResponse({ ok: false, error: "Missing connection id" }, 400);
  const now = Date.now();
  for (const [key, pending] of states) {
    if (pending.expiresAt < now) states.delete(key);
  }
  const nextState = crypto.randomUUID();
  states.set(nextState, {
    user: runtime.user,
    connectionId: id,
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });
  const result = (await runtime.commands.execute(
    "finance.yahoo.oauth.authorize",
    { id, state: nextState },
    crypto.randomUUID(),
    { source: "oauth" },
  )) as { url?: unknown };
  if (typeof result.url !== "string") {
    return jsonResponse({ ok: false, error: "Yahoo authorize URL missing" }, 500);
  }
  return redirectResponse(result.url);
}
function redirectResponse(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}
function handleSharedReport(
  request: Bun.BunRequest<"/api/share/report/:token">,
  deps: ApiDeps,
): Response {
  const found = deps.sharedReport(request.params.token);
  if (!found) return jsonResponse({ ok: false, error: "Report not found" }, 404);
  const { report } = found;
  const timeline = found.timeline();
  return jsonResponse({
    ok: true,
    report: {
      id: report.id,
      createdAt: report.createdAt,
      topics: report.topics,
      markdown: report.markdown,
      narration: report.narration,
      sources: report.sources,
      hasAudio: report.hasAudio,
      audioMime: report.audioMime,
      audioDurationMs: report.audioDurationMs,
      ...(timeline ? { timeline } : {}),
    },
  });
}
function handleSharedReportAudio(
  request: Bun.BunRequest<"/api/share/report/:token/audio">,
  deps: ApiDeps,
): Response {
  const audio = deps.sharedReport(request.params.token)?.audio();
  if (!audio) return jsonResponse({ ok: false, error: "Audio not found" }, 404);
  return new Response(audio.audio, {
    headers: {
      "Content-Type": audio.mimeType,
      "Content-Disposition": "inline",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
interface ExecuteMessageInput {
  type: string;
  payload: unknown;
  correlationId: string;
  source: string;
}
async function executeMessage(
  runtime: ApiRuntime,
  { type, payload, correlationId, source }: ExecuteMessageInput,
): Promise<{ result: unknown; accepted: boolean }> {
  // Read-only commands are quiet: no audit events, so polling cannot feed itself.
  if (type.startsWith("hook.") || !runtime.commands.isQuiet(type)) {
    runtime.bus.publish(
      "message.received",
      { type, correlationId, payload },
      { source, correlationId },
    );
  }
  // Fire-and-forget channels: forwarded to the bus, no reply.
  if (type.startsWith("hook.")) {
    const record =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};
    const channel = type.slice("hook.".length);
    const event = typeof record.event === "string" ? record.event : "message";
    runtime.bus.publish(
      "hook.received",
      { channel, event },
      { source: `hook:${channel}`, correlationId },
    );
    runtime.bus.publish(
      `hook.${channel}`,
      { channel, event, payload },
      { source: `hook:${channel}`, correlationId },
    );
    return { result: { ok: true, accepted: true, type, correlationId }, accepted: true };
  }
  const result = await runtime.commands.execute(type, payload, correlationId, { source });
  return { result, accepted: false };
}
async function handleSocketMessage(
  ws: Bun.ServerWebSocket<WsData>,
  runtime: ApiRuntime,
  raw: string,
): Promise<void> {
  let frame: WsRequest;
  try {
    frame = JSON.parse(raw) as WsRequest;
  } catch {
    sendSocketError(ws, undefined, "Message must be valid JSON", "VALIDATION_ERROR");
    return;
  }
  const id =
    typeof frame.id === "string" && frame.id.trim() ? frame.id.trim() : undefined;
  let meta: { type: string; correlationId: string };
  try {
    meta = messageMeta(frame);
  } catch (error) {
    sendSocketError(ws, id, errorMessage(error), "VALIDATION_ERROR");
    return;
  }
  try {
    const { result } = await executeMessage(runtime, {
      ...meta,
      payload: frame.payload ?? null,
      source: "ui",
    });
    sendSocket(ws, { type: "result", id, ok: true, result });
  } catch (error) {
    sendSocketError(
      ws,
      id,
      errorMessage(error),
      error instanceof AppError ? error.code : "INTERNAL_ERROR",
    );
  }
}
function sendSocket(ws: Bun.ServerWebSocket<WsData>, frame: unknown): void {
  try {
    ws.send(JSON.stringify(frame));
  } catch {
    // A closing socket drops its replies; the client reconnects and retries.
  }
}
function sendSocketError(
  ws: Bun.ServerWebSocket<WsData>,
  id: string | undefined,
  error: string,
  code: string,
): void {
  sendSocket(ws, { type: "error", id, ok: false, error, code });
}
function messageMeta(message: { type?: unknown; correlationId?: unknown }): {
  type: string;
  correlationId: string;
} {
  if (typeof message.type !== "string" || !message.type.trim()) {
    throw new ValidationError(`"type" must be a non-empty string`);
  }
  return {
    type: message.type.trim(),
    correlationId:
      typeof message.correlationId === "string" && message.correlationId.trim()
        ? message.correlationId.trim()
        : crypto.randomUUID(),
  };
}
async function processMessage(request: Request, runtime: ApiRuntime): Promise<Response> {
  const message = await readJson<InboundMessage>(request);
  const meta = messageMeta(message);
  const { result, accepted } = await executeMessage(runtime, {
    ...meta,
    payload: message.payload ?? null,
    source: "webhook",
  });
  if (accepted) return jsonResponse(result, 202);
  return jsonResponse({ ok: true, ...meta, result });
}
function jsonResponse(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}
function errorResponse(error: unknown): Response {
  const message = errorMessage(error);
  const code = error instanceof AppError ? error.code : "INTERNAL_ERROR";
  let status = 500;
  if (error instanceof ValidationError) status = 400;
  if (error instanceof NotFoundError) status = 404;
  if (code === "PROVIDER_ERROR") status = 502;
  if (status === 500) {
    console.error("[api] request failed:", error);
  }
  return jsonResponse({ ok: false, error: message, code }, status);
}
async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
}
async function serveWeb(request: Request, webDist: string | null): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ error: "Not found" }, 404);
  }
  if (!webDist) {
    return jsonResponse(
      { error: "UI is not built. Run `bun run build:web` or use the Vite dev server." },
      404,
    );
  }
  const url = new URL(request.url);
  const requested = decodeURIComponent(url.pathname);
  const relative = requested === "/" ? "index.html" : requested.replace(/^\/+/, "");
  const root = resolve(webDist);
  const candidate = resolve(root, normalize(relative));
  if (candidate.startsWith(root)) {
    const file = Bun.file(candidate);
    if (await file.exists()) {
      return new Response(file);
    }
  }
  const index = Bun.file(join(root, "index.html"));
  if (await index.exists()) {
    return new Response(index, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  return jsonResponse({ error: "Not found" }, 404);
}
