import assert from "node:assert/strict";
import { forbiddenPublicNames } from "./check-public-env.mjs";
assert.deepEqual(
  forbiddenPublicNames({
    VITE_GOOGLE_CLIENT_SECRET: "example",
    VITE_DATABASE_URL: "example",
    VITE_UPSTASH_REDIS_REST_TOKEN: "example",
    VITE_REDIS_REST_URL: "example",
    VITE_QSTASH_CURRENT_SIGNING_KEY: "example",
    VITE_RECURRING_WORKER_DATABASE_URL: "example",
    VITE_SUPABASE_SERVICE_ROLE_KEY: "example",
    VITE_GOOGLE_CLIENT_ID: "public",
    VITE_SUPABASE_PUBLISHABLE_KEY: "public",
    NEON_REVIEW_COOKIE_SECRET: "server-only",
    VITE_NEON_REVIEW_AUTH_URL: "public",
    VITE_UNUSED_SECRET: "",
  }),
  [
    "VITE_DATABASE_URL",
    "VITE_GOOGLE_CLIENT_SECRET",
    "VITE_QSTASH_CURRENT_SIGNING_KEY",
    "VITE_RECURRING_WORKER_DATABASE_URL",
    "VITE_REDIS_REST_URL",
    "VITE_SUPABASE_SERVICE_ROLE_KEY",
    "VITE_UPSTASH_REDIS_REST_TOKEN",
  ],
);
console.log("Public environment boundary test passed");
