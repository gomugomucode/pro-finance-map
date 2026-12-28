import { createClient } from "@neon/neon-js/supabase";
import type { Database } from "../supabase/types";
type ReviewDatabase = Database & {
  public: {
    Functions: {
      review_google_identity_verified: { Args: Record<string, never>; Returns: boolean };
    };
  };
};

/** Deliberately isolated from the active Supabase client until signed-in QA passes. */
export function validateNeonReviewEndpoint(
  value: string | undefined,
  service: "auth" | "data",
): URL {
  if (!value) throw new Error(`Missing Neon review ${service} URL`);
  const url = new URL(value);
  const validHost =
    service === "auth" ? /\.neonauth\..*\.aws\.neon\.tech$/ : /\.apirest\..*\.aws\.neon\.tech$/;
  const validPath = service === "auth" ? /^\/[\w-]+\/auth\/?$/ : /^\/[\w-]+\/rest\/v1\/?$/;
  if (
    url.protocol !== "https:" ||
    !validHost.test(url.hostname) ||
    !validPath.test(url.pathname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.port
  )
    throw new Error(`Invalid Neon review ${service} URL`);
  return url;
}

export function createNeonReviewClient(config: {
  enabled: boolean;
  authUrl?: string;
  dataUrl?: string;
}) {
  if (!config.enabled) throw new Error("Neon review is disabled");
  const auth = validateNeonReviewEndpoint(config.authUrl, "auth");
  const data = validateNeonReviewEndpoint(config.dataUrl, "data");
  if (
    auth.hostname.split(".")[0] !== data.hostname.split(".")[0] ||
    auth.pathname.split("/")[1] !== data.pathname.split("/")[1]
  )
    throw new Error("Neon Auth and Data API must use the same branch and database");
  return createClient<ReviewDatabase>({
    auth: { url: auth.toString(), allowAnonymous: false },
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
  });
}
