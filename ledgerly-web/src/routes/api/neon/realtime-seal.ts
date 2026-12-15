import { createFileRoute } from "@tanstack/react-router";
import { resolveNeonSessionFromRequest } from "@/integrations/neon/auth.server";
import { sealActivityEventsQuery } from "@/integrations/neon/realtime.server";

export const Route = createFileRoute("/api/neon/realtime-seal")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await resolveNeonSessionFromRequest(request);
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const sealedQuery = await sealActivityEventsQuery(user.id);
        return Response.json(sealedQuery, {
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
