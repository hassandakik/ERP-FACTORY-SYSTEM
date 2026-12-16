export const retailLedgerApi = {
  cashReasons: "/api/retail/financial/cash-reasons",
  inventoryReconciliation: "/api/retail/financial/inventory-reconciliation",
  previewOpening: (openingDate: string) =>
    `/api/retail/financial/inventory-opening/preview?openingDate=${encodeURIComponent(openingDate)}`,
  applyOpening: "/api/retail/financial/inventory-opening/apply",
} as const;
