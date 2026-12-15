export const BUSINESS_PERMISSIONS = [
  "dashboard:view",
  "profits:view",
  "sales:read",
  "sales:write",
  "sales:return",
  "purchases:read",
  "purchases:write",
  "expenses:read",
  "expenses:write",
  "parties:read",
  "parties:write",
  "inventory:read",
  "inventory:write",
  "accounts:read",
  "accounts:write",
  "reports:view",
  "reports:export",
  "documents:manage",
  "staff:manage",
  "notifications:manage",
  "settings:manage",
] as const;

export type BusinessPermission = (typeof BUSINESS_PERMISSIONS)[number];

export const ROLE_PERMISSION_PRESETS: Record<string, readonly BusinessPermission[]> = {
  owner: BUSINESS_PERMISSIONS,
  manager: BUSINESS_PERMISSIONS.filter((p) => p !== "staff:manage" && p !== "settings:manage"),
  cashier: [
    "dashboard:view",
    "sales:read",
    "sales:write",
    "parties:read",
    "parties:write",
    "inventory:read",
    "expenses:write",
    "documents:manage",
  ],
  accountant: [
    "dashboard:view",
    "profits:view",
    "sales:read",
    "purchases:read",
    "expenses:read",
    "expenses:write",
    "parties:read",
    "inventory:read",
    "accounts:read",
    "reports:view",
    "reports:export",
    "documents:manage",
  ],
};

export function hasPermission(
  permissions: readonly string[],
  required: BusinessPermission,
): boolean {
  return permissions.includes(required);
}
