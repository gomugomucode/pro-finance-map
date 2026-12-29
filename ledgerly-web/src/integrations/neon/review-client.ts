import { createClient } from "@neon/neon-js/supabase";
import type { Database } from "../supabase/types";
type ReviewDatabase = Database & {
  public: {
    Functions: {
      review_google_identity_verified: { Args: Record<string, never>; Returns: boolean };
    };
  };
};

import { validateNeonReviewEndpoint } from "./review-endpoints";
export { validateNeonReviewEndpoint } from "./review-endpoints";

export function createNeonReviewClient(config: {
  enabled: boolean;
  authUrl?: string;
  dataUrl?: string;
  proxyOrigin?: string;
}) {
  if (!config.enabled) throw new Error("Neon review is disabled");
  const auth = validateNeonReviewEndpoint(config.authUrl, "auth");
  const data = validateNeonReviewEndpoint(config.dataUrl, "data");
  if (
    auth.hostname.split(".")[0] !== data.hostname.split(".")[0] ||
    auth.pathname.split("/")[1] !== data.pathname.split("/")[1]
  )
    throw new Error("Neon Auth and Data API must use the same branch and database");
  if (!config.proxyOrigin) throw new Error("Neon review requires a same-origin auth proxy");
  const origin = new URL(config.proxyOrigin);
  if (origin.protocol !== "https:" || origin.origin !== config.proxyOrigin)
    throw new Error("Invalid review origin");
  return createClient<ReviewDatabase>({
    auth: { url: new URL("/api/auth", origin).href, allowAnonymous: false },
    dataApi: { url: data.toString() },
  });
}

export function getNeonReviewClient() {
  if (typeof window === "undefined")
    throw new Error("Neon review browser client requires a browser");
  return createNeonReviewClient({
    enabled: import.meta.env.VITE_NEON_REVIEW_ENABLED === "true",
    authUrl: import.meta.env.VITE_NEON_REVIEW_AUTH_URL,
    dataUrl: import.meta.env.VITE_NEON_REVIEW_DATA_URL,
    proxyOrigin: window.location.origin,
  });
}
