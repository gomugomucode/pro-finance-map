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
      url.pathname === "/auth" ||
      url.pathname.startsWith("/api/")
    )
      return "/business";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/business";
  }
}
