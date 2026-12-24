export const BASE = "/api/intercompany-container-trading";
export const PROPERTIES = { id: 9, companyType: "properties" } as const;

export function trade(over: Record<string, unknown> = {}) {
  return {
    tradeId: 11,
    physicalContainerId: 5,
    relationshipId: 1,
    sourceCompanyId: 9,
    destinationCompanyId: 24,
    destinationPoId: 301,
    version: 2,
    state: "active",
    containerNumber: "MSCU1",
    physicalStatus: "OTW",
    landedCost: "100.00",
    received: null,
    canceled: null,
    hasSharedInvoices: false,
    pendingSharedAllocation: false,
    accountingNetted: true,
    ...over,
  };
}
