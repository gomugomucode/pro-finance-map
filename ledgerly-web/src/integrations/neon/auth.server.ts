import { ensureNeonEnvLoaded } from "./env.server";
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequest, setCookie, setResponseHeader } from "@tanstack/react-start/server";
import {
  createAuthServer,
  extractNeonAuthCookies,
  handleAuthProxyRequest,
} from "@neon/auth/server";
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface NeonAuthenticatedUser {
  id: string;
  email: string | null;
  name: string | null;
  source: "neon-cookie" | "neon-jwt";
}

function getAuthConfig() {
  ensureNeonEnvLoaded();
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl) {
    throw new Error("Missing NEON_AUTH_BASE_URL environment variable.");
  }
  if (!cookieSecret || cookieSecret.length < 32) {
    throw new Error("Missing or short NEON_AUTH_COOKIE_SECRET (must be at least 32 characters).");
  }
  const sameSite: "lax" | "strict" = process.env.NODE_ENV === "production" ? "lax" : "lax";
  return { baseUrl, cookieSecret, sameSite };
}

let _authServer: ReturnType<typeof createAuthServer> | undefined;

export function getNeonAuthServer() {
  if (!_authServer) {
    const cfg = getAuthConfig();
    _authServer = createAuthServer({
      ...cfg,
      context: () => {
        const request = getRequest();
        return {
          getCookies: () => extractNeonAuthCookies(request.headers),
          setCookie: (name, value, options) => {
            setCookie(name, value, {
              maxAge: options.maxAge,
              expires: options.expires,
              domain: options.domain,
              path: options.path,
              secure: options.secure,
              httpOnly: options.httpOnly,
              sameSite: options.sameSite,
            });
          },
          getHeader: (name) => request.headers.get(name),
          getOrigin: () => request.headers.get("origin") ?? new URL(request.url).origin,
          getFramework: () => "tanstack-start",
        };
      },
    });
  }
  return _authServer;
}

export async function proxyNeonAuthRequest(request: Request, splatPath: string): Promise<Response> {
  const cfg = getAuthConfig();
  return handleAuthProxyRequest({
    request,
    path: splatPath,
    baseUrl: cfg.baseUrl,
    cookieSecret: cfg.cookieSecret,
    sameSite: cfg.sameSite,
  });
}

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

export async function verifyNeonBearerJwt(token: string): Promise<NeonAuthenticatedUser | null> {
  ensureNeonEnvLoaded();
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!jwksUrl || !baseUrl || !token) return null;

  try {
    if (!cachedJwks) {
      cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
    }
    const issuer = new URL(baseUrl).origin;
    const { payload } = await jwtVerify(token, cachedJwks, { issuer });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    return {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
      name: typeof payload.name === "string" ? payload.name : null,
      source: "neon-jwt",
    };
  } catch {
    return null;
  }
}

export async function resolveNeonSessionFromRequest(
  request?: Request,
): Promise<NeonAuthenticatedUser | null> {
  const req = request ?? getRequest();
  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    const jwtUser = await verifyNeonBearerJwt(bearer);
    if (jwtUser) return jwtUser;
  }

  try {
    const authServer = getNeonAuthServer();
    const { data } = await authServer.getSession();
    if (data?.user?.id) {
      return {
        id: data.user.id,
        email: data.user.email ?? null,
        name: data.user.name ?? null,
        source: "neon-cookie",
      };
    }
  } catch {
    // No active Neon cookie session
  }
  return null;
}

export const requireNeonAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const user = await resolveNeonSessionFromRequest();
  if (!user) {
    throw new Error("UNAUTHORIZED: Sign in with Neon Auth to continue.");
  }
  return next({ context: { neonUser: user } });
});

export const getNeonSessionUser = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  return resolveNeonSessionFromRequest();
});
