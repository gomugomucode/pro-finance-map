import { createClient } from "@neon/neon-js/supabase";
import type { Database } from "../supabase/types";
type ReviewDatabase = Database & {
  public: {
    Functions: {
      review_google_identity_verified: { Args: Record<string, never>; Returns: boolean };
      review_business_access: { Args: Record<string, never>; Returns: unknown };
      review_pilot_workspaces: { Args: Record<string, never>; Returns: unknown };
      review_pilot_summary: { Args: { _business_id: string }; Returns: unknown };
      review_pilot_post: {
        Args: {
          _business_id: string;
          _request_id: string;
          _kind: string;
          _payload: import("../supabase/types").Json;
        };
        Returns: string;
      };
      review_accept_migrated_staff_invites: { Args: Record<string, never>; Returns: number };
    };
  };
};

import { resolveReviewEndpoints, reviewMode } from "./review-policy";
export { validateNeonReviewEndpoint } from "./review-endpoints";

export function createNeonReviewClient(config: {
  enabled: boolean;
  authUrl?: string;
  dataUrl?: string;
  proxyOrigin?: string;
}) {
  if (!config.enabled) throw new Error("Neon review is disabled");
  const { data } = resolveReviewEndpoints(config.authUrl, config.dataUrl);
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
  if (reviewMode(import.meta.env.VITE_NEON_REVIEW_MODE) !== "migration")
    throw new Error("Financial review is unavailable in auth-only mode");
  return createNeonReviewClient({
    enabled: import.meta.env.VITE_NEON_REVIEW_ENABLED === "true",
    authUrl: import.meta.env.VITE_NEON_REVIEW_AUTH_URL,
    dataUrl: import.meta.env.VITE_NEON_REVIEW_DATA_URL,
    proxyOrigin: window.location.origin,
  });
}
