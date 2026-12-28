import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/neon/realtime-seal")({
  server: {
    handlers: {
      POST: () =>
        Response.json(
          { error: "Legacy Neon endpoint retired" },
          { status: 410, headers: { "Cache-Control": "no-store" } },
        ),
    },
  },
});
