import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { reviewDataOrigin } from "./integrations/neon/review-policy";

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

function buildConnectSrc(requestUrl?: URL): string {
  const sources = new Set<string>(["'self'"]);
  for (const raw of [
    process.env.SUPABASE_URL,
    process.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_URL,
  ]) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (
        parsed.protocol === "https:" ||
        (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname))
      ) {
        sources.add(parsed.origin);
        sources.add(`${parsed.protocol === "https:" ? "wss:" : "ws:"}//${parsed.host}`);
      }
    } catch {
      /* Ignore malformed configuration. */
    }
  }
  const reviewOrigin = requestUrl && reviewDataOrigin(requestUrl, process.env);
  if (reviewOrigin) sources.add(reviewOrigin);
  return Array.from(sources).join(" ");
}

function attachSecurityHeaders(
  response: Response,
  requestId?: string,
  correlationId?: string,
  requestUrl?: URL,
): Response {
  const headers = new Headers(response.headers);
  headers.set(
    "Content-Security-Policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline' https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src ${buildConnectSrc(requestUrl)}; object-src 'none'; base-uri 'self'; frame-ancestors 'none';`,
  );
  headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Referrer-Policy"))
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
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
    const url = new URL(request.url);
    const requestId =
      request.headers.get("x-request-id") || `req_${Math.random().toString(36).substring(2, 11)}`;
    const correlationId =
      request.headers.get("x-correlation-id") ||
      `corr_${Math.random().toString(36).substring(2, 11)}`;

    if (url.pathname === "/api/jobs/recurring") {
      const { handleRecurringQstash } = await import("./lib/recurring-qstash.server");
      return attachSecurityHeaders(await handleRecurringQstash(request), requestId, correlationId);
    }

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
      const isReady = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY);

      return attachSecurityHeaders(
        new Response(
          JSON.stringify({
            status: isReady ? "ready" : "not_ready",
            backend: "supabase",
            configuration: isReady ? "configured" : "unconfigured",
            connectivity: "not_checked",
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
      if (
        url.pathname === "/ledger-share" ||
        url.pathname === "/api/ledger-share" ||
        url.pathname === "/neon-review"
      ) {
        const privateHeaders = new Headers(normalized.headers);
        privateHeaders.set("Cache-Control", "private, no-store, max-age=0");
        privateHeaders.set("Referrer-Policy", "no-referrer");
        privateHeaders.set("X-Robots-Tag", "noindex, nofollow, noarchive");
        return attachSecurityHeaders(
          new Response(normalized.body, { status: normalized.status, headers: privateHeaders }),
          requestId,
          correlationId,
          url,
        );
      }
      return attachSecurityHeaders(normalized, requestId, correlationId, url);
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
