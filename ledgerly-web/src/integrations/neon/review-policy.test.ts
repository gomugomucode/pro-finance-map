import { describe, expect, it } from "vitest";
import { resolveReviewEndpoints, reviewDataOrigin } from "./review-policy";

const origin = "https://review.example.com";
const env = {
  VERCEL_ENV: "preview",
  VITE_NEON_REVIEW_ENABLED: "true",
  NEON_REVIEW_ORIGIN: origin,
  VITE_NEON_REVIEW_AUTH_URL:
    "https://ep-review.neonauth.c-6.ap-southeast-1.aws.neon.tech/neondb/auth",
  VITE_NEON_REVIEW_DATA_URL:
    "https://ep-review.apirest.c-6.ap-southeast-1.aws.neon.tech/neondb/rest/v1",
};
describe("Neon review connection policy", () => {
  it("allows only the exact Data API origin on the designated review page", () => {
    expect(reviewDataOrigin(new URL(origin + "/neon-review"), env)).toBe(
      new URL(env.VITE_NEON_REVIEW_DATA_URL).origin,
    );
    for (const url of [origin + "/business", "https://another.example.com/neon-review"])
      expect(reviewDataOrigin(new URL(url), env)).toBeNull();
    expect(
      reviewDataOrigin(new URL(origin + "/neon-review"), { ...env, VERCEL_ENV: "production" }),
    ).toBeNull();
  });
  it("rejects mismatched regions, clusters, database and endpoint hosts", () => {
    for (const data of [
      env.VITE_NEON_REVIEW_DATA_URL.replace("ap-southeast-1", "us-east-1"),
      env.VITE_NEON_REVIEW_DATA_URL.replace("c-6", "c-7"),
      env.VITE_NEON_REVIEW_DATA_URL.replace("neondb", "other"),
      env.VITE_NEON_REVIEW_DATA_URL.replace("ep-review", "ep-other"),
    ]) {
      expect(() => resolveReviewEndpoints(env.VITE_NEON_REVIEW_AUTH_URL, data)).toThrow();
      expect(
        reviewDataOrigin(new URL(origin + "/neon-review"), {
          ...env,
          VITE_NEON_REVIEW_DATA_URL: data,
        }),
      ).toBeNull();
    }
  });
});

it("never allows a cross-origin Data API in auth-only or invalid mode", () => {
  for (const mode of ["auth-only", "unknown"]) {
    expect(
      reviewDataOrigin(new URL(origin + "/neon-review"), {
        ...env,
        VITE_NEON_REVIEW_MODE: mode,
      }),
    ).toBeNull();
  }
});
