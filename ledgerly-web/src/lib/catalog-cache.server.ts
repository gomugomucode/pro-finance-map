import { z } from "zod";
import { cacheAside, invalidateCache, redisClient, redisConfig, redisKey } from "./redis.server";

const categoriesSchema = z
  .array(
    z.object({
      id: z.string().uuid(),
      business_id: z.string().uuid(),
      name: z.string(),
      description: z.string().nullable(),
      created_at: z.string(),
    }),
  )
  .max(10000);
export type CachedCategory = z.infer<typeof categoriesSchema>[number];

function connection(business: string) {
  try {
    const cfg = redisConfig();
    if (cfg)
      return {
        redis: redisClient(cfg),
        key: redisKey(cfg.namespace, "catalog", "product-categories:" + business),
      };
  } catch {
    /* optional cache configuration cannot block inventory */
  }
  return { redis: null, key: "" };
}

export function readCatalogCategories(business: string, load: () => Promise<unknown>) {
  const { redis, key } = connection(business);
  const parse = (value: unknown) => {
    const rows = categoriesSchema.parse(value);
    if (rows.some((row) => row.business_id !== business)) throw new Error("Invalid category scope");
    return rows;
  };
  return cacheAside(redis, key, 30, async () => parse(await load()), parse);
}

export async function invalidateCatalogCategories(business: string) {
  const { redis, key } = connection(business);
  await invalidateCache(redis, key);
}
