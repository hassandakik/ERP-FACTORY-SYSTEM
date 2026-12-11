export interface InventoryReconciliationRow {
  id: string;
  kind: "sale" | "receipt";
  code: string;
  name: string;
  location: string;
  reference: string;
  effectUsd: string;
}

export interface InventoryReconciliation {
  day: string;
  companyId: number;
  status: "available" | "not-applicable" | "too-large";
  rows: InventoryReconciliationRow[];
  netEffectUsd: string | null;
}
