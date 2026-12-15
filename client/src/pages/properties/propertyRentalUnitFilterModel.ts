import type { Unit } from "./property-rental/types";

export const propertyRentalHeaderFields = ["unit", "dimensions", "tenant"] as const;
export type PropertyRentalHeaderField = (typeof propertyRentalHeaderFields)[number];

export const propertyRentalHeaderLabels = { unit: "Unit", dimensions: "Dimensions", tenant: "Tenant" } as const;
export const propertyRentalHeaderKinds = { unit: "text", dimensions: "text", tenant: "text" } as const;
export const propertyRentalHeaderValues = {
  unit: (row: Unit) => row.unitNumber || null,
  dimensions: (row: Unit) => row.dimensions || row.size || null,
  tenant: (row: Unit) => row.contract?.tenantName || null,
};

export function retainRentalGroups(
  original: Array<[string, Unit[]]>,
  filteredRows: readonly Unit[]
): Array<[string, Unit[]]> {
  const rank = new Map(filteredRows.map((unit, index) => [unit, index]));
  return original.flatMap(([group, entries]) => {
    const rows = entries.filter((unit) => rank.has(unit)).sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    return rows.length ? [[group, rows] as [string, Unit[]]] : [];
  });
}

export type ContractedUnit = Unit & { contract: NonNullable<Unit["contract"]> };

export function eligibleRentalContracts(units: readonly Unit[]): ContractedUnit[] {
  return units.filter(
    (unit): unit is ContractedUnit => !!unit.contract && !unit.isShared && !unit.isInternalLeaseProjection
  );
}
