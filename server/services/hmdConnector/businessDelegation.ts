import { isCreateOnlyVerifiedSignature } from "@shared/createOnlyRolePolicy";
import { customBusinessGrantFor, verifiedCustomAction } from "@shared/customBusinessActions";
import { selectedMutationRulesAllowed } from "@shared/customPageActions";
import { CUSTOM_BASE, type CustomUserType } from "@shared/customUserTypes";
import { customActionAllowed } from "../security/customRequestPolicy";
import { assignedType } from "../security/customUserTypes";
import { SecurityFault } from "hmd-system-connector/security";
import { companyActor } from "./businessLedger";
import entries from "./business-writes.json";

const supported = new Set([
  "erp.parties",
  "erp.suppliers.edit",
  "erp.stock",
  "erp.rentals",
  "properties.rentals",
  "factory.rentals",
  "retail.products",
  "factory.stock-allocation",
  "factory.invoicing",
]);
export function verifiedMasterCreate(resource: string, action: string) {
  if (!supported.has(resource) || action !== "create") return false;
  const rule = entries.find((b) => b.resource === resource && b.action === action);
  if (!rule) return false;
  const [method, path] = rule.routeId.replace(/#\d+$/, "").split(" ");
  return isCreateOnlyVerifiedSignature(method, path);
}
function verifiedRoute(entry: CustomUserType, resource: string, action: string) {
  const rule = entries.find((b) => b.resource === resource && b.action === action);
  if (!rule || !rule.features.every((k) => entry.grants.includes(k))) return null;
  const ids = [rule.routeId];
  if (!selectedMutationRulesAllowed(entry.pageActionSignatures, ids, false)) return null;
  const verified = verifiedCustomAction(ids, false);
  if (!verified || verified.resource !== rule.permission || verified.action !== action) return null;
  return verified;
}
export function delegatedMaster(entry: CustomUserType | undefined, resource: string, action: string, body?: unknown) {
  if (!entry || !supported.has(resource)) return false;
  const verified = verifiedRoute(entry, resource, action);
  if (!verified) return false;
  const grant = customBusinessGrantFor(entry.businessActions ?? [], verified);
  if (!grant || (action === "delete" && grant.days === undefined)) return false;
  return customActionAllowed(entry, grant, body ?? (action === "edit" ? { phone: "" } : undefined));
}
export async function masterActor(
  tx: Parameters<typeof companyActor>[0],
  companyId: number,
  userId: string,
  { resource, action, body }: { resource: string; action: string; body: unknown }
) {
  const actor = await companyActor(tx, companyId, userId, [
    "Admin",
    CUSTOM_BASE,
    ...(verifiedMasterCreate(resource, action) ? ["Create Only"] : []),
  ]);
  if (actor.role === CUSTOM_BASE) {
    const assignment = await assignedType(tx, companyId, userId, true);
    if (!delegatedMaster(assignment?.entry, resource, action, body)) throw new SecurityFault("access_denied");
  }
  return actor;
}
