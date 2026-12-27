// Extracted from ./costingVoucherResync.ts — the argument type of resyncPoVoucherCosting.
import type { purchaseOrders } from "@shared/schema";
import type { toMoney } from "../../../lib/money";
import type { calcPoAmountsExact } from "../../../services/containers/poAmounts";
import type Decimal from "decimal.js";
import type { Request } from "express";

/** One purchase order's costing figures and the running sync counters that resyncPoVoucherCosting updates. */
export type ResyncPoVoucherCostingArgs = {
  po: typeof purchaseOrders.$inferSelect;
  hasParentFreight: boolean;
  isSameCompanyPo: boolean;
  poFreightParentAccountId: number | null;
  poFreight: ReturnType<typeof toMoney>;
  grossTotal: ReturnType<typeof calcPoAmountsExact>["grossTotal"];
  hasOwnFreight: boolean;
  freightAccountId: number | null;
  expectedLocalTotal: Decimal;
  req: Request;
  intercoTotal: ReturnType<typeof calcPoAmountsExact>["intercoTotal"];
  cNum: string;
  poCounts: {
    scannedPOs: number;
    updatedLocalVouchers: number;
    updatedParentVouchers: number;
    updatedFreightVouchers: number;
  };
};
