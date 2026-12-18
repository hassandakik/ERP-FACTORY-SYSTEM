// Extracted from ./erpNetPositionSalesProfitBridge.ts
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";

export type SalesProfitReconciliation = {
  whatWeHave: number;
  whatWeOwe: number;
  opening?: number;
  closing?: number;
  historicalStockDifference?: number;
  lubumbashi?: { basis?: ErpNetPositionReconciliation["lubumbashiBasis"] };
  kinshasa?: {
    basis?: ErpNetPositionReconciliation["kinshasaBasis"];
    accessCash: number;
    salesReturns: number;
    postedSales: number;
    exactCost?: number;
  };
  jnahIncome?: { accessMoney: number; salesReturns: number };
  mali?: { ledgerBasis?: number };
  zambiaAdjustments?: { accessCash: number; unrealizedFx: number; postedSales?: number; salesReturns?: number };
  assets?: ReadonlyArray<{ name: string; value: number }>;
  liabilities?: ReadonlyArray<{ name: string; value: number }>;
  beiraBasis?: { opening: number; purchaseAndDutyCost: number; supplierReclassification: number };
  auditedStockDifferences?: ReadonlyArray<{ label: string; value: number }>;
};
