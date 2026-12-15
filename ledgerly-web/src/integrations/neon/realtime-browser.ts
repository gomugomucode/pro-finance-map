import { createRealtimeClient, nodePostgresParsers } from "@neon/realtime/client";

export function createNeonRealtimeBrowserClient() {
  if (typeof window === "undefined") {
    return null;
  }
  const url = import.meta.env.VITE_NEON_REALTIME_URL;
  if (!url) {
    return null;
  }
  return createRealtimeClient({
    url,
    parsers: { ...nodePostgresParsers },
  });
}
