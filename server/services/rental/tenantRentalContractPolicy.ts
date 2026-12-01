import { and, eq } from "drizzle-orm";
import { propertyContracts, propertyUnits } from "@shared/schema";

/** Owned tenant shops; landlord rentals do not enter this population. */
export function ownedTenantShopContractFilter(companyId: number, module: string) {
  return and(
    eq(propertyContracts.companyId, companyId),
    eq(propertyContracts.module, module),
    eq(propertyContracts.status, "ACTIVE"),
    eq(propertyUnits.unitType, "SHOP")
  );
}

/** Linked leases are tenant obligations irrespective of the owner's unit type. */
export function linkedTenantContractFilter(companyId: number) {
  return and(eq(propertyContracts.linkedCompanyId, companyId), eq(propertyContracts.status, "ACTIVE"));
}

/** Preserve first/last projection precedence while counting each contract once. */
export function mergeTenantRentalContracts<T extends { id: number }, U extends { id: number }>(
  owned: readonly T[],
  linked: readonly U[],
  precedence: "first" | "last"
): Array<T | U> {
  const unique = new Map<number, T | U>();
  for (const contract of [...owned, ...linked]) {
    if (precedence === "first" && unique.has(contract.id)) continue;
    unique.set(contract.id, contract);
  }
  return [...unique.values()];
}
