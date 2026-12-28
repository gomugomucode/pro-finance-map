import { describe, expect, it } from "vitest";
import { createNeonReviewClient, validateNeonReviewEndpoint } from "./review-client";
const authUrl = "https://ep-review.neonauth.c-6.ap-southeast-1.aws.neon.tech/neondb/auth";
const dataUrl = "https://ep-review.apirest.c-6.ap-southeast-1.aws.neon.tech/neondb/rest/v1";
describe("Neon review client", () => {
  it("rejects disabled configuration without fallback", () =>
    expect(() => createNeonReviewClient({ enabled: false, authUrl, dataUrl })).toThrow("disabled"));
  it("rejects non-Neon endpoints and credentials in URL", () => {
    expect(() => validateNeonReviewEndpoint("https://example.com/neondb/auth", "auth")).toThrow(
      "Invalid",
    );
    expect(() => validateNeonReviewEndpoint(authUrl + "?secret=example", "auth")).toThrow(
      "Invalid",
    );
    expect(() => validateNeonReviewEndpoint(authUrl.replace("https:", "http:"), "auth")).toThrow(
      "Invalid",
    );
  });
  it("rejects cross-branch auth and data pairing", () =>
    expect(() =>
      createNeonReviewClient({
        enabled: true,
        authUrl,
        dataUrl: dataUrl.replace("ep-review", "ep-other"),
      }),
    ).toThrow("same branch"));
  it("accepts branch-scoped HTTPS endpoints", () => {
    expect(validateNeonReviewEndpoint(authUrl, "auth").hostname).toContain("neonauth");
    expect(validateNeonReviewEndpoint(dataUrl, "data").pathname).toBe("/neondb/rest/v1");
  });
});
