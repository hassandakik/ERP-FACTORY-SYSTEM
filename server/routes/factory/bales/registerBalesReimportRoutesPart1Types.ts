// Extracted from ./registerBalesReimportRoutesPart1.ts
import type { db } from "../../../db";
import type { factoryBaleImportBatches, factoryBaleProducts, factoryBales, factoryCategories } from "@shared/schema";

/** One data row of the bale reimport spreadsheet. */
export type BaleImportRow = {
  referenceNumber: string;
  articleCode: string;
  productName: string;
  category: string;
  weightKg: string;
  costPerKg: string;
  totalCost: string;
  erpLocationId: number | null;
  status: string;
  mixBatchId: number | null;
  baleCode: string;
  grade: string;
  finalizedAt: string;
};

export type ReimportTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ImportedBaleProduct = typeof factoryBaleProducts.$inferSelect;
export type ImportedBaleCategory = typeof factoryCategories.$inferSelect;
export type ImportedBaleBatch = typeof factoryBaleImportBatches.$inferSelect;
export type ImportedBaleProductsByName = Map<string, ImportedBaleProduct>;
export type ImportedBaleProductsByArticle = Map<string | undefined, ImportedBaleProduct>;
export type ImportedBaleCategoriesByName = Map<string | undefined, ImportedBaleCategory>;

export type ReimportBaleRow = typeof factoryBales.$inferSelect & {
  _product?: typeof factoryBaleProducts.$inferSelect;
};
