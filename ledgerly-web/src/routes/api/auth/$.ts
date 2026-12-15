import { createFileRoute } from "@tanstack/react-router";
import { proxyNeonAuthRequest } from "@/integrations/neon/auth.server";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      ANY: ({ request, params }) => proxyNeonAuthRequest(request, params._splat ?? ""),
    },
  },
});
