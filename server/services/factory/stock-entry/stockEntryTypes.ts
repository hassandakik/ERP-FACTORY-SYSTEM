/** One line of a stock entry, as the entry forms send it. */
export interface StockEntryItem {
  productId: number;
  qty?: number | string | null;
  quantity?: number | string | null;
  weightPerBale?: number | string | null;
  weightPerBaleKg?: number | string | null;
  finalizedBy?: number | string | null;
  productionPositionId?: number | string | null;
  overrideLogoId?: number | string | null;
  /** False for a line that is stocked at once inside an entry that also holds pending bales. */
  pending?: boolean;
}

export interface StockEntry {
  companyId: number;
  erpLocationId: number;
  mixBatchId?: number | null;
  items: StockEntryItem[];
  entryDate?: string | null;
}
