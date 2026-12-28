import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/neon/status")({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          { error: "Legacy Neon endpoint retired" },
          { status: 410, headers: { "Cache-Control": "no-store" } },
        ),
    },
  },
});
