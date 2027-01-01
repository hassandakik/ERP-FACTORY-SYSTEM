/** What a reviewed quick-adjustment plan is asked for, and what it answers. */
export interface QuickAdjustmentPlanInput {
  companyId: number;
  stockItemId: number;
  locationId: number;
  direction: "add" | "subtract";
  quantity: number | string;
  businessDate: string;
}

export interface QuickAdjustmentPlanReady {
  status: "ready";
  stockItem: { id: number; code: string };
  location: { id: number; name: string };
  beforeQuantity: string;
  afterQuantity: string;
  beforeValue: string;
  afterValue: string;
  valueDelta: string;
  journal: null | {
    inventoryAccountId: number;
    adjustmentAccountId: number;
    amount: string;
    inventorySide: "debit" | "credit";
  };
}

export type QuickAdjustmentPlanResult =
  | QuickAdjustmentPlanReady
  | {
      status: "blocked";
      code:
        | "invalid_location"
        | "invalid_item"
        | "invalid_period"
        | "insufficient_stock"
        | "invalid_account"
        | "unsupported_workflow";
    };
