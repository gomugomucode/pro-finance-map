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
