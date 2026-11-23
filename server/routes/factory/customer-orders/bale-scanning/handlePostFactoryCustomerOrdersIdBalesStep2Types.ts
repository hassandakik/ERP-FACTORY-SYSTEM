// Extracted from ./handlePostFactoryCustomerOrdersIdBalesStep2.ts
import type { db } from "../../../../db";
import type { factoryBales } from "@shared/schema";
import type {
  handlePostFactoryCustomerOrdersIdBalesStep1,
  PickResult,
} from "./handlePostFactoryCustomerOrdersIdBalesStep1";

/** What the scan's first step (before the transaction) hands on. */
export type BaleScanContext = Extract<
  Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdBalesStep1>>,
  { done: false }
>;

export type BaleScanTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A step that ends the scan: the transaction returns `value`. */
export type BaleScanStop = { done: true; value: PickResult };

/** The locked bale row a scan resolved to, with its product's canonical fields. */
export type ScannedLoadingBale = Pick<
  typeof factoryBales.$inferSelect,
  | "id"
  | "status"
  | "referenceNumber"
  | "baleCode"
  | "articleCode"
  | "productName"
  | "productId"
  | "weightKg"
  | "stockEntryDate"
> & {
  productArticleCode: string | null;
  canonicalProductName: string | null;
  canonicalProductNameAr: string | null;
  productSellingPrice: string | null;
  reservedInThisOrder: boolean;
  removedFromThisOrder: boolean;
};
