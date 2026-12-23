import business from "./business-reads.json";
import type { PoolClient } from "pg";
import type { isolatedIdentity } from "./isolatedIdentity";
import type { Intent } from "hmd-system-connector/security";

type Access = NonNullable<Awaited<ReturnType<ReturnType<typeof isolatedIdentity>["resolve"]>>>;
const ownerFactoryViews = new Set(["factory.containers", "factory.mixing", "factory.loading", "factory.loading.scan"]);
const catalog = new Map(business.map((b) => ["phase5." + b.name, b]));
export const businessRules = business.map((b) => ({
  id: "phase5." + b.name,
  resource: b.resource,
  permission: b.resource,
  requires: b.action,
  action: b.action,
  registration: "isolated",
  risk: "read",
  features: b.features,
}));
function enrolled(a: Access, intent: Intent) {
  return (
    intent.risk === "read" &&
    a.grant.employeeId === a.employeeId &&
    a.grant.companyId === a.companyId &&
    a.companyId === intent.companyId &&
    a.grant.operations.includes(intent.operationId) &&
    !a.customType &&
    !a.viewOnly &&
    a.locationId === null &&
    !a.hidden.length
  );
}
function readRole(a: Access, b: (typeof business)[number]) {
  return (
    ["Admin", "Developer"].includes(a.role) ||
    (a.role === "Owner" && b.action === "view" && ownerFactoryViews.has(b.pageId))
  );
}
export async function allowBusinessRead(client: PoolClient, a: Access, intent: Intent) {
  const b = catalog.get(intent.operationId);
  if (!b || !enrolled(a, intent) || !readRole(a, b)) return false;
  if (
    b.action !== intent.action ||
    b.resource !== intent.resource ||
    !a.can(b.resource, "view") ||
    !a.can(b.resource, b.action)
  )
    return false;
  const area = b.pageId.split(".")[0];
  if (area !== "factory") return a.companyType === area;
  if (!["factory", "factory_v2"].includes(a.companyType)) return false;
  const denied = await client.query(
    "select 1 from factory_user_profiles where company_id=$1 and user_id=$2 and (not has_factory_access or hide_all_costs or cardinality(hidden_cost_fields)>0) for share",
    [a.companyId, a.employeeId]
  );
  return denied.rowCount === 0;
}
