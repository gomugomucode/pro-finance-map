import { createFileRoute } from "@tanstack/react-router";
import { readSharedStatement } from "@/lib/statement-share.server";

export const Route = createFileRoute("/api/ledger-share")({
  server: { handlers: { POST: ({ request }) => readSharedStatement(request) } },
});
