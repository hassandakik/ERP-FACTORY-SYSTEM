import type { Request } from "express";
import type Decimal from "decimal.js";
import type { FactoryBale } from "@shared/schema";
import type { DbTransaction } from "../../../db";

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

/** Stocks one entry inside the caller's transaction; the stock entry route supplies it. */
export type FinalizeStockEntry = (
  tx: DbTransaction,
  entry: StockEntry,
  req: Request,
  effectiveDate: string
) => Promise<{
  bales: FactoryBale[];
  totalWeight: Decimal;
  autoPriorityAllocations: unknown[];
  automaticPriorityModeEnabled: boolean;
}>;
