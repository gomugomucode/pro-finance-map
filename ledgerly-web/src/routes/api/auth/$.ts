import { createFileRoute } from "@tanstack/react-router";
import { proxyReviewAuth } from "@/integrations/neon/review-proxy.server";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      ANY: ({ request, params }) => proxyReviewAuth(request, params._splat ?? ""),
    },
  },
});
