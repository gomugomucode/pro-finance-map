import { ensureNeonEnvLoaded } from "./integrations/neon/env.server";
import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
  request?: Request,
): Promise<Response> {
  if (request?.signal?.aborted) {
    return new Response(null, { status: 499 });
  }
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function buildConnectSrc(): string {
  const sources = new Set<string>([
    "'self'",
    "https://reolkedgerlsqmklxhez.supabase.co",
    "https://*.neon.tech",
    "wss://*.neon.tech",
  ]);
  for (const raw of [
    process.env.NEON_AUTH_BASE_URL,
    process.env.NEON_REALTIME_URL,
    process.env.AWS_ENDPOINT_URL_S3,
  ]) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      sources.add(parsed.origin);
      if (parsed.protocol === "wss:") {
        sources.add(`https://${parsed.host}`);
      } else if (parsed.protocol === "https:") {
        sources.add(`wss://${parsed.host}`);
      }
    } catch {
      // ignore malformed URL env var
    }
  }
  return Array.from(sources).join(" ");
}

function attachSecurityHeaders(
  response: Response,
  requestId?: string,
  correlationId?: string,
): Response {
  const headers = new Headers(response.headers);
  headers.set(
    "Content-Security-Policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src ${buildConnectSrc()};`,
  );
  headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (requestId) headers.set("X-Request-ID", requestId);
  if (correlationId) headers.set("X-Correlation-ID", correlationId);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const startTime = Date.now();

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    ensureNeonEnvLoaded();
    const url = new URL(request.url);
    const requestId =
      request.headers.get("x-request-id") || `req_${Math.random().toString(36).substring(2, 11)}`;
    const correlationId =
      request.headers.get("x-correlation-id") ||
      `corr_${Math.random().toString(36).substring(2, 11)}`;

    // Health, Readiness, and Liveness endpoints
    if (url.pathname === "/api/health") {
      return attachSecurityHeaders(
        new Response(
          JSON.stringify({
            status: "healthy",
            uptime_seconds: Math.floor((Date.now() - startTime) / 1000),
            timestamp: new Date().toISOString(),
            version: "1.0.0",
            environment: process.env.NODE_ENV || "development",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
        requestId,
        correlationId,
      );
    }

    if (url.pathname === "/api/liveness") {
      return attachSecurityHeaders(
        new Response(
          JSON.stringify({
            status: "alive",
            timestamp: new Date().toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
        requestId,
        correlationId,
      );
    }

    if (url.pathname === "/api/readiness") {
      const hasPostgres = Boolean(process.env.DATABASE_URL);
      const hasAuth = Boolean(process.env.NEON_AUTH_BASE_URL);
      const hasStorage = Boolean(
        process.env.AWS_ACCESS_KEY_ID &&
        process.env.AWS_SECRET_ACCESS_KEY &&
        process.env.AWS_ENDPOINT_URL_S3,
      );
      const hasRealtime = Boolean(
        process.env.NEON_REALTIME_URL && process.env.NEON_REALTIME_SECRET,
      );
      const hasAiGateway = Boolean(
        process.env.NEON_AI_GATEWAY_BASE_URL && process.env.NEON_AI_GATEWAY_TOKEN,
      );
      const hasFunctions = Boolean(
        process.env.NEON_BRANCH_ID && process.env.NEON_FUNCTION_HOST_SUFFIX,
      );
      const isReady = hasPostgres || process.env.NODE_ENV !== "production";

      return attachSecurityHeaders(
        new Response(
          JSON.stringify({
            status: isReady ? "ready" : "not_ready",
            services: {
              database: hasPostgres ? "connected" : "unconfigured",
              auth: hasAuth ? "operational" : "unconfigured",
              storage: hasStorage ? "operational" : "unconfigured",
              realtime: hasRealtime ? "operational" : "unconfigured",
              ai_gateway: hasAiGateway ? "configured" : "unconfigured",
              functions: hasFunctions ? "configured" : "unconfigured",
            },
            timestamp: new Date().toISOString(),
          }),
          { status: isReady ? 200 : 503, headers: { "Content-Type": "application/json" } },
        ),
        requestId,
        correlationId,
      );
    }

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response, request);
      return attachSecurityHeaders(normalized, requestId, correlationId);
    } catch (error) {
      if (
        request.signal?.aborted ||
        (error instanceof Error &&
          (error.name === "AbortError" || (error as { code?: string }).code === "ECONNRESET"))
      ) {
        return new Response(null, { status: 499 });
      }
      console.error(error);
      const errRes = new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
      return attachSecurityHeaders(errRes, requestId, correlationId);
    }
  },
};
