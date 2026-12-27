import { codeLabel } from "@/components/CodeLabel";
import { settingsUsersText, type SettingsUsersMessageKey } from "@/i18n/catalog/settings-users";
import {
  ACCESS_CONTROL_ACTIONS,
  ACCESS_CONTROL_RESOURCES,
  CREATE_ONLY_ROLE,
  type AccessControlAction,
  type AccessControlResource,
  type AccessDecision,
} from "@shared/accessControlV2";

export type RoleRule = {
  roleKey: string;
  resource: AccessControlResource;
  action: AccessControlAction;
  decision: AccessDecision;
};
export type RoleChange = Omit<RoleRule, "roleKey">;
export type RoleRuleKey = `${AccessControlResource}:${AccessControlAction}`;

export const matrixActions = ACCESS_CONTROL_ACTIONS;
export const matrixResources = ACCESS_CONTROL_RESOURCES;
export const decisions = ["inherit", "allow", "deny"] as const;

export function ruleKey(resource: AccessControlResource, action: AccessControlAction): RoleRuleKey {
  return `${resource}:${action}`;
}
export function roleRulesFor(rules: RoleRule[], role: string): Map<RoleRuleKey, AccessDecision> {
  return new Map(
    rules
      .filter((entry) => entry.roleKey === role)
      .map((entry) => [ruleKey(entry.resource, entry.action), entry.decision])
  );
}
/** UI and server share the same immutable baseline. Backend remains authoritative. */
export function canStageRoleDecision(
  role: string,
  resource: AccessControlResource,
  action: AccessControlAction,
  decision: AccessDecision
): boolean {
  if (decision !== "allow") return true;
  if (resource.startsWith("system.")) return false;
  if (action === "manage_settings" || action === "manage_users" || action === "repair") return false;
  if (
    role === CREATE_ONLY_ROLE &&
    ["edit", "delete", "approve", "finalize", "void", "reverse", "import"].includes(action)
  )
    return false;
  return true;
}
export function pendingRoleChanges(
  saved: Map<RoleRuleKey, AccessDecision>,
  edited: Map<RoleRuleKey, AccessDecision>
): RoleChange[] {
  const result: RoleChange[] = [];
  for (const resource of matrixResources) {
    for (const action of matrixActions) {
      const key = ruleKey(resource, action);
      const before = saved.get(key) ?? "inherit";
      const after = edited.get(key) ?? "inherit";
      if (before !== after) result.push({ resource, action, decision: after });
    }
  }
  return result;
}
const RESOURCE_TEXT: Partial<Record<string, SettingsUsersMessageKey>> = {
  vouchers: "settings-users.resource.vouchers",
  accounts: "settings-users.resource.accounts",
  suppliers: "settings-users.resource.suppliers",
  customers: "settings-users.resource.customers",
  stock_items: "settings-users.resource.stockItems",
  inventory: "settings-users.resource.inventory",
  stock_transfers: "settings-users.resource.stockTransfers",
  purchase_orders: "settings-users.resource.purchaseOrders",
  containers: "settings-users.resource.containers",
  sales: "settings-users.resource.sales",
  payroll: "settings-users.resource.payroll",
  analytics: "settings-users.resource.analytics",
  raw_stock: "settings-users.resource.rawStock",
  mix_batches: "settings-users.resource.mixBatches",
  production: "settings-users.resource.production",
  bales: "settings-users.resource.bales",
  customer_orders: "settings-users.resource.customerOrders",
  accounting: "settings-users.resource.accounting",
  employees: "settings-users.resource.employees",
  transfers: "settings-users.resource.transfers",
  units: "settings-users.resource.units",
  payments: "settings-users.resource.payments",
  users: "settings-users.resource.users",
  settings: "settings-users.resource.settings",
  stock_imports: "settings-users.resource.stockImports",
  pos: "settings-users.resource.pos",
  contracts: "settings-users.resource.contracts",
  maintenance: "settings-users.resource.maintenance",
};

export function readableResource(resource: string): string {
  const name = resource.split(".")[1];
  const key = RESOURCE_TEXT[name];
  return key ? settingsUsersText(key) : codeLabel(name);
}
