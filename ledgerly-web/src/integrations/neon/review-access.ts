import { z } from "zod";
import { BUSINESS_PERMISSIONS } from "@/lib/business-permissions";

const accessSchema = z
  .object({
    workspaces: z
      .array(
        z
          .object({
            role: z.enum(["owner", "manager", "cashier", "accountant", "custom"]),
            permissions: z.array(z.enum(BUSINESS_PERMISSIONS)).max(BUSINESS_PERMISSIONS.length),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

export function parseReviewAccess(value: unknown) {
  return accessSchema.parse(value);
}
export type ReviewAccess = ReturnType<typeof parseReviewAccess>;
