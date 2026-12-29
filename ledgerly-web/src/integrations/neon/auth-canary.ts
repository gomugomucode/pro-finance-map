import { createAuthClient } from "@neon/auth";
import { validateNeonReviewEndpoint } from "./review-endpoints";
import { reviewMode } from "./review-policy";

export function createAuthCanary(config: {
  enabled: boolean;
  mode?: string;
  authUrl?: string;
  origin: string;
}) {
  if (!config.enabled || reviewMode(config.mode) !== "auth-only")
    throw new Error("Auth-only review is disabled");
  validateNeonReviewEndpoint(config.authUrl, "auth");
  const origin = new URL(config.origin);
  if (origin.protocol !== "https:" || origin.origin !== config.origin)
    throw new Error("Invalid canary origin");
  // Official Neon SDK, using the existing narrow same-origin proxy. No Data API client.
  return createAuthClient(new URL("/api/auth", origin).href, { allowAnonymous: false });
}

export type CanaryState = "signed-out" | "session-verified" | "email-unverified" | "error";

/** No private user or session values are rendered or persisted by the canary. */
export function classifyCanarySession(result: unknown): CanaryState {
  if (!result || typeof result !== "object" || !("data" in result) || !("error" in result))
    return "error";
  if (result.error) return "error";
  if (result.data === null) return "signed-out";
  if (
    !result.data ||
    typeof result.data !== "object" ||
    !("user" in result.data) ||
    !("session" in result.data) ||
    !result.data.session ||
    typeof result.data.session !== "object"
  )
    return "error";
  const user = result.data.user;
  if (
    !user ||
    typeof user !== "object" ||
    !("id" in user) ||
    typeof user.id !== "string" ||
    !user.id ||
    !("emailVerified" in user)
  )
    return "error";
  const session = result.data.session;
  if (
    !("id" in session) ||
    typeof session.id !== "string" ||
    !session.id ||
    !("userId" in session) ||
    session.userId !== user.id
  )
    return "error";
  if (user.emailVerified === true) return "session-verified";
  if (user.emailVerified === false) return "email-unverified";
  return "error";
}
