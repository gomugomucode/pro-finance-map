import { validateNeonReviewEndpoint } from "./review-endpoints";

type Env = Record<string, string | undefined>;

/** The default preserves the existing migration review. Unknown modes fail closed. */
export function reviewMode(value?: string): "migration" | "auth-only" {
  if (!value || value === "migration") return "migration";
  if (value === "auth-only") return value;
  throw new Error("Invalid Neon review mode");
}

/** Both services must belong to the same full endpoint hostname and database. */
export function resolveReviewEndpoints(authUrl?: string, dataUrl?: string) {
  const auth = validateNeonReviewEndpoint(authUrl, "auth");
  const data = validateNeonReviewEndpoint(dataUrl, "data");
  if (
    auth.hostname.replace(".neonauth.", ".apirest.") !== data.hostname ||
    auth.pathname.split("/")[1] !== data.pathname.split("/")[1]
  ) {
    throw new Error("Neon Auth and Data API must use the same branch and database");
  }
  return { auth, data };
}

/** Do not broaden CSP for ordinary production routes or untrusted previews. */
export function reviewDataOrigin(requestUrl: URL, env: Env): string | null {
  if (
    env.VERCEL_ENV !== "preview" ||
    env.VITE_NEON_REVIEW_ENABLED !== "true" ||
    requestUrl.pathname !== "/neon-review" ||
    requestUrl.protocol !== "https:" ||
    requestUrl.origin !== env.NEON_REVIEW_ORIGIN
  )
    return null;
  try {
    if (reviewMode(env.VITE_NEON_REVIEW_MODE) !== "migration") return null;
    return resolveReviewEndpoints(env.VITE_NEON_REVIEW_AUTH_URL, env.VITE_NEON_REVIEW_DATA_URL).data
      .origin;
  } catch {
    return null;
  }
}
