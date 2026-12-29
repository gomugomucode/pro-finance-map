import { describe, expect, it } from "vitest";
import { parseReviewAccess } from "./review-access";
describe("review business access payload", () => {
  it("accepts limited workspace permission metadata", () => {
    expect(
      parseReviewAccess({ workspaces: [{ role: "cashier", permissions: ["sales:write"] }] })
        .workspaces,
    ).toHaveLength(1);
  });
  it("rejects data fields, unknown permissions and unexpected role names", () => {
    for (const workspace of [
      { role: "owner", permissions: ["sales:read"], balance: 500 },
      { role: "owner", permissions: ["unknown:write"] },
      { role: "unexpected", permissions: [] },
    ])
      expect(() => parseReviewAccess({ workspaces: [workspace] })).toThrow();
  });
});
