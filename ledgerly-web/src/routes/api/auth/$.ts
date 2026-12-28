import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      ANY: () =>
        Response.json(
          { error: "Legacy Neon endpoint retired" },
          { status: 410, headers: { "Cache-Control": "no-store" } },
        ),
    },
  },
});
