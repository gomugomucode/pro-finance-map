/** Only same-origin application paths are allowed after authentication. */
export function safeAuthRedirect(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    [...value].some((c) => c === "\\" || c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    return "/business";
  try {
    const url = new URL(value, "https://app.invalid");
    if (
      url.origin !== "https://app.invalid" ||
      url.pathname === "/" ||
      /^\/(?:auth|api)(?:\/|$)/i.test(url.pathname) ||
      /%2f|%5c|%00/i.test(url.pathname)
    )
      return "/business";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/business";
  }
}

/** Keep a fixed allowlisted callback URL; the destination is tab-local, never a secret. */
export const OAUTH_DESTINATION_KEY = "khataflow:oauth-destination";

export function authCallbackUrl(origin: string): string {
  return new URL("/auth", origin).toString();
}

export function rememberAuthDestination(destination: unknown): void {
  try {
    sessionStorage.setItem(OAUTH_DESTINATION_KEY, safeAuthRedirect(destination));
  } catch {
    // Storage may be blocked. The safe default remains /business.
  }
}

export function pendingAuthDestination(): string | null {
  try {
    return sessionStorage.getItem(OAUTH_DESTINATION_KEY);
  } catch {
    return null;
  }
}

export function clearAuthDestination(): void {
  try {
    sessionStorage.removeItem(OAUTH_DESTINATION_KEY);
  } catch {
    // No sensitive material is stored here.
  }
}
