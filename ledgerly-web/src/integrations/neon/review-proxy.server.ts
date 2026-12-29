import { handleAuthProxyRequest } from "@neon/auth/server";
import { resolveReviewEndpoints, reviewMode } from "./review-policy";
import { validateNeonReviewEndpoint } from "./review-endpoints";

type Env = Record<string, string | undefined>;
const endpoints = new Map([
  ["get-session", "GET"],
  ["token", "GET"],
  ["sign-in/social", "POST"],
  ["sign-out", "POST"],
]);
const response = (status: number) =>
  Response.json(
    { error: "Neon review auth unavailable" },
    { status, headers: { "Cache-Control": "no-store" } },
  );

/** Exact-origin SDK-backed OAuth proxy. Production requires explicit auth-only opt-in. */
export function reviewProxyConfig(request: Request, path: string, env: Env) {
  // Production may expose only the explicit Auth-only checkpoint, never migration RPCs.
  const productionCanary =
    env.VERCEL_ENV === "production" &&
    env.NEON_AUTH_CANARY_PRODUCTION === "true" &&
    env.VITE_NEON_REVIEW_MODE === "auth-only";
  if (
    (env.VERCEL_ENV !== "preview" && !productionCanary) ||
    env.VITE_NEON_REVIEW_ENABLED !== "true"
  )
    return response(410);
  const origin = env.NEON_REVIEW_ORIGIN;
  const cookieSecret = env.NEON_REVIEW_COOKIE_SECRET;
  const url = new URL(request.url);
  if (!origin || !cookieSecret || cookieSecret.length < 32) return response(503);
  if (url.protocol !== "https:" || url.origin !== origin) return response(403);
  if (!endpoints.has(path)) return response(404);
  if (endpoints.get(path) !== request.method) return response(405);
  const sender = request.headers.get("origin");
  if (
    (sender && sender !== origin) ||
    (request.method === "POST" && sender !== origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return response(403);
  try {
    const mode = reviewMode(env.VITE_NEON_REVIEW_MODE);
    // The provider-only canary has no Data API and never offers bearer tokens.
    if (mode === "auth-only" && path === "token") return response(404);
    const auth =
      mode === "auth-only"
        ? validateNeonReviewEndpoint(env.VITE_NEON_REVIEW_AUTH_URL, "auth")
        : resolveReviewEndpoints(env.VITE_NEON_REVIEW_AUTH_URL, env.VITE_NEON_REVIEW_DATA_URL).auth;
    return { baseUrl: auth.href.replace(/\/$/, ""), cookieSecret };
  } catch {
    return response(503);
  }
}

export async function proxyReviewAuth(request: Request, path: string, env: Env = process.env) {
  const config = reviewProxyConfig(request, path, env);
  if (config instanceof Response) return config;
  if (path === "sign-in/social") {
    // Do not permit the review proxy to initiate other providers or callback redirects.
    try {
      const body = await request.clone().json();
      if (
        body.provider !== "google" ||
        body.callbackURL !== new URL("/neon-review", request.url).href ||
        (body.errorCallbackURL && body.errorCallbackURL !== body.callbackURL) ||
        (body.newUserCallbackURL && body.newUserCallbackURL !== body.callbackURL) ||
        body.idToken
      )
        return response(403);
    } catch {
      return response(400);
    }
  }
  try {
    // A returned OAuth verifier must be exchanged even if an older session exists.
    if (path === "get-session") {
      const url = new URL(request.url);
      url.searchParams.set("disableCookieCache", "true");
      request = new Request(url, { method: "GET", headers: request.headers });
    }
    const upstream = await handleAuthProxyRequest({
      request,
      path,
      ...config,
      sameSite: "lax",
      sessionDataTtl: 60,
    });
    const headers = new Headers(upstream.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return response(502);
  }
}
