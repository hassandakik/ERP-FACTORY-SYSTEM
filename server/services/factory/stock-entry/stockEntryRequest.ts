import { HttpError } from "../../../lib/httpError";

/** One line of a stock entry cart. Older clients send `qty` and `weightPerBaleKg`. */
export interface StockEntryItem {
  productId: number;
  quantity?: string | number | null;
  qty?: string | number | null;
  weightPerBale?: string | number | null;
  weightPerBaleKg?: string | number | null;
  finalizedBy?: string | number | null;
  productionPositionId?: string | number | null;
  overrideLogoId?: string | number | null;
  pending?: boolean;
}

/** A stock entry whose company and location were checked for the signed-in user. */
export interface StockEntryRequest {
  companyId: number;
  items: StockEntryItem[];
  erpLocationId: number;
  mixBatchId?: number | null;
  entryDate?: string | null;
}

/** A stock entry the signed-in user may not make as sent; the route answers with its own status. */
export class StockEntryRefusal extends HttpError {}
