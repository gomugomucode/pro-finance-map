import { createInternalNeonAuth } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

function resolveClientAuthBaseUrl(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return import.meta.env.VITE_NEON_AUTH_URL || "http://localhost:3000";
}

const internalNeonAuth = createInternalNeonAuth(resolveClientAuthBaseUrl(), {
  adapter: BetterAuthReactAdapter(),
});

export const neonAuthClient = internalNeonAuth.adapter;

export async function getNeonAuthJwt(): Promise<string | null> {
  if (typeof window !== "undefined") {
    try {
      const res = await fetch(`${window.location.origin}/api/auth/token`, {
        method: "GET",
        credentials: "include",
      });
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as { token?: string } | null;
        if (typeof body?.token === "string" && body.token.length > 0) {
          return body.token;
        }
      }
    } catch {
      // fall through to Neon SDK method
    }
  }
  try {
    return await internalNeonAuth.getJWTToken();
  } catch {
    return null;
  }
}
