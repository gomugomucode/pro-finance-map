import type { BusinessPermission } from "./business-permissions";

export const BUSINESS_WORKFLOWS = [
  {
    to: "/sales",
    label: "New invoice",
    description: "Bill a customer",
    read: "sales:read",
    write: "sales:write",
  },
  {
    to: "/purchases",
    label: "Record purchase",
    description: "Enter a supplier bill",
    read: "purchases:read",
    write: "purchases:write",
  },
  {
    to: "/expenses",
    label: "Add expense",
    description: "Record operating costs",
    read: "expenses:read",
    write: "expenses:write",
  },
  {
    to: "/parties",
    label: "Add party",
    description: "Create a customer or supplier",
    read: "parties:read",
    write: "parties:write",
  },
  {
    to: "/inventory",
    label: "Add product",
    description: "Set up a stock item",
    read: "inventory:read",
    write: "inventory:write",
  },
] as const satisfies readonly {
  to: string;
  label: string;
  description: string;
  read: BusinessPermission;
  write: BusinessPermission;
}[];

export function availableBusinessWorkflows(
  can: (permission: BusinessPermission) => boolean,
  ready: boolean,
) {
  return ready
    ? BUSINESS_WORKFLOWS.filter((workflow) => can(workflow.read) && can(workflow.write))
    : [];
}

export function validateCreateSearch(search: Record<string, unknown>): { create?: true } {
  return search.create === true || search.create === "true" ? { create: true } : {};
}

export function canUsePos(can: (permission: BusinessPermission) => boolean) {
  return can("sales:read") && can("sales:write") && can("inventory:read") && can("parties:read");
}

const READ_PERMISSIONS: Record<string, BusinessPermission> = {
  "/business": "dashboard:view",
  "/sales": "sales:read",
  "/purchases": "purchases:read",
  "/expenses": "expenses:read",
  "/parties": "parties:read",
  "/inventory": "inventory:read",
  "/business-accounts": "accounts:read",
  "/documents": "documents:manage",
  "/reports": "reports:view",
  "/staff": "staff:manage",
  "/business-settings": "settings:manage",
};

export function canOpenBusinessRoute(
  to: string,
  can: (permission: BusinessPermission) => boolean,
  supportsBusinessModules: boolean,
  hasBusiness: boolean,
) {
  if (to === "/business") return supportsBusinessModules && (!hasBusiness || can("dashboard:view"));
  if (to === "/pos") return supportsBusinessModules && hasBusiness && canUsePos(can);
  if (to === "/neon-hub") return false;
  const permission = READ_PERMISSIONS[to];
  return permission ? supportsBusinessModules && hasBusiness && can(permission) : true;
}
