import { createFileRoute } from "@tanstack/react-router";
import { pgQuery } from "@/integrations/neon/db.server";
import { listNeonObjects } from "@/integrations/neon/storage.server";
import { listAiGatewayModels } from "@/integrations/neon/ai.server";
import { invokeNeonFunction } from "@/integrations/neon/functions.server";
import { sealActivityEventsQuery } from "@/integrations/neon/realtime.server";

export const Route = createFileRoute("/api/neon/status")({
  server: {
    handlers: {
      GET: async () => {
        const [postgres, storage, functions, aiGateway, realtime] = await Promise.all([
          pgQuery<{ db: string; now: string }>(
            "SELECT current_database() AS db, now()::text AS now",
          )
            .then((r) => ({ ok: true, database: r.rows[0]?.db, serverTime: r.rows[0]?.now }))
            .catch((e: unknown) => ({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })),
          listNeonObjects("")
            .then((items) => ({ ok: true, bucket: "uploads", objectCount: items.length }))
            .catch((e: unknown) => ({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })),
          invokeNeonFunction({ slug: "khataapi", path: "/health" })
            .then((res) => ({ ok: res.ok, status: res.status, url: res.url, data: res.data }))
            .catch((e: unknown) => ({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })),
          listAiGatewayModels().catch((e: unknown) => ({
            ok: false,
            status: 500,
            models: [],
            error: e instanceof Error ? e.message : String(e),
          })),
          sealActivityEventsQuery("healthcheck")
            .then((s) => ({
              ok: Boolean(s.capability),
              queryFingerprint: s.queryFingerprint,
              expiresAt: s.expiresAt,
            }))
            .catch((e: unknown) => ({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })),
        ]);

        return Response.json({
          branch: process.env.NEON_BRANCH || "unknown",
          branchId: process.env.NEON_BRANCH_ID || "unknown",
          services: {
            postgres,
            auth: {
              ok: Boolean(process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_JWKS_URL),
              baseUrl: process.env.NEON_AUTH_BASE_URL || null,
            },
            storage,
            functions,
            aiGateway,
            realtime,
          },
        });
      },
    },
  },
});
