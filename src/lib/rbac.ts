// Role → permission matrix. Shared by server guards and the UI (to hide what a role cannot do).
export type Role = "OWNER" | "MANAGER" | "ACCOUNTANT" | "STAFF";

export const PERMISSIONS = [
  "dashboard.view", "finance.view", "finance.edit", "finance.delete",
  "inventory.view", "inventory.edit", "customers.view", "customers.edit", "kyc.reveal",
  "billing.view", "billing.create", "billing.issue", "billing.cancel", "templates.manage",
  "emi.view", "emi.manage", "payments.record",
  "leads.manage", "service.manage", "suppliers.manage", "quotations.manage",
  "staff.manage", "attendance.self", "settings.manage", "audit.view", "backup.manage", "reports.export", "catalogue.manage",
  "money.view", "money.manage", "cash.close",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);
const MATRIX: Record<Role, Set<Permission>> = {
  OWNER: ALL,
  MANAGER: new Set(PERMISSIONS.filter((p) => !["backup.manage", "settings.manage", "finance.delete", "money.view", "money.manage"].includes(p))),
  ACCOUNTANT: new Set<Permission>([
    "dashboard.view", "finance.view", "finance.edit", "inventory.view", "customers.view",
    "billing.view", "billing.create", "billing.issue", "emi.view", "emi.manage", "payments.record",
    "suppliers.manage", "quotations.manage", "reports.export", "attendance.self", "audit.view",
    "money.view", "cash.close",
  ]),
  STAFF: new Set<Permission>([
    "inventory.view", "customers.view", "customers.edit", "billing.view", "billing.create",
    "emi.view", "payments.record", "leads.manage", "service.manage", "quotations.manage", "attendance.self",
  ]),
};

export const can = (role: Role | undefined | null, perm: Permission) => !!role && MATRIX[role].has(perm);
export const permissionsFor = (role: Role) => [...MATRIX[role]];
export const ROLE_LABEL: Record<Role, string> = { OWNER: "Owner", MANAGER: "Manager", ACCOUNTANT: "Accountant", STAFF: "Staff" };
