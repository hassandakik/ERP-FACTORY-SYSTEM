import type { AccessControlResource } from "./accessControlV2";
import { CREATE_ONLY_VERIFIED_CREATE_SIGNATURES, type CreateOnlyVerifiedCreateName } from "./createOnlyRolePolicy";

export const VERIFIED_CUSTOM_ACTION_NAMES = ["create", "edit", "delete"] as const;
type VerifiedAction = (typeof VERIFIED_CUSTOM_ACTION_NAMES)[number];
export interface CustomBusinessGrant {
  resource: AccessControlResource;
  action: VerifiedAction;
  /** Required for delete; null is unlimited. Never supplied for create. */
  days?: number | null;
}

const createResources: Record<CreateOnlyVerifiedCreateName, AccessControlResource> = {
  suppliers: "erp.suppliers",
  customers: "erp.customers",
  stockItems: "erp.stock_items",
  factoryBaleBatch: "factory.bales",
  factoryCustomerOrders: "factory.customer_orders",
  rentalUnits: "properties.units",
  rentalContracts: "properties.contracts",
  retailProducts: "retail.stock_items",
  spSales: "erp.sales",
};

const creates = Object.entries(CREATE_ONLY_VERIFIED_CREATE_SIGNATURES).flatMap(([name, signatures]) =>
  signatures.map((signature) => ({
    signature,
    resource: createResources[name as CreateOnlyVerifiedCreateName],
    action: "create" as const,
  }))
);

/** Only explicit, handler-reviewed routes. Never authorize from the candidate map. */
export const VERIFIED_CUSTOM_ACTIONS = [
  ...creates,
  { signature: "PATCH /api/suppliers/:id", resource: "erp.suppliers", action: "edit" },
  { signature: "PUT /api/customers/:id", resource: "erp.customers", action: "edit" },
  {
    signature: "PATCH /api/factory/customer-orders/:id/loading-note",
    resource: "factory.customer_orders",
    action: "edit",
  },
  { signature: "PATCH /api/stock-items/:id", resource: "erp.stock_items", action: "edit" },
  { signature: "DELETE /api/stock-items/:id", resource: "erp.stock_items", action: "delete" },
  { signature: "DELETE /api/suppliers/:id", resource: "erp.suppliers", action: "delete" },
  { signature: "DELETE /api/customers/:id", resource: "erp.customers", action: "delete" },
  { signature: "DELETE /api/factory/mix-batches/:id", resource: "factory.mix_batches", action: "delete" },
  { signature: "DELETE /api/factory/customer-orders/:id", resource: "factory.customer_orders", action: "delete" },
] as const;

function key(grant: Pick<CustomBusinessGrant, "resource" | "action">) {
  return grant.resource + ":" + grant.action;
}

export const customBusinessCapabilities = [
  ...new Map(VERIFIED_CUSTOM_ACTIONS.map((entry) => [key(entry), entry])).values(),
];

export function validCustomBusinessGrants(grants: readonly CustomBusinessGrant[]): boolean {
  const keys = new Set(customBusinessCapabilities.map(key));
  const seen = new Set<string>();
  for (const grant of grants) {
    const k = key(grant);
    if (!keys.has(k) || seen.has(k)) return false;
    if (grant.action === "delete") {
      if (
        grant.days !== null &&
        (typeof grant.days !== "number" || !Number.isSafeInteger(grant.days) || grant.days < 1)
      ) {
        return false;
      }
    } else if (grant.days !== undefined) return false;
    seen.add(k);
  }
  return true;
}

/** Use the manifest resolver's registered signatures, not strings supplied by the caller. */
export function verifiedCustomAction(ruleIds: readonly string[], methodFallback: boolean) {
  if (methodFallback || !ruleIds.length) return null;
  const actions = ruleIds.map((id) =>
    VERIFIED_CUSTOM_ACTIONS.find((entry) => entry.signature === id.replace(/#\d+$/, ""))
  );
  const first = actions[0];
  if (!first || actions.some((entry) => !entry || key(entry) !== key(first))) return null;
  return first;
}

export function customBusinessGrantFor(
  grants: readonly CustomBusinessGrant[],
  action: Pick<CustomBusinessGrant, "resource" | "action">
) {
  return grants.find((entry) => key(entry) === key(action));
}
