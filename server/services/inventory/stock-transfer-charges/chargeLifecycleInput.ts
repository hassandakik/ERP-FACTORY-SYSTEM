import type { StockTransferChargeInput, NormalizedStockTransferCharges } from "../stockTransferChargePosting";
import type { StockChargeLifecycleState } from "../stockTransferChargeLifecycleState";
import type { ExpectedOrder } from "./firstChargeEligibility";

export interface LifecycleInput {
  expectedOrder?: ExpectedOrder;
  clearDraftCharges?: true;
  keepDraft?: boolean;
  companyId: number;
  transferId: number;
  userId: string;
  date: string;
  action: "attach" | "save-draft" | "finalize" | "revise" | "reverse" | "make-optional" | "reopen" | "repost";
  expectedRevision: number;
  requestId: string;
  digest: string;
  charges?: StockTransferChargeInput[];
}

export type ChargeTransitionFor<LockedOrder> = {
  input: LifecycleInput;
  order: LockedOrder;
  previous: StockChargeLifecycleState;
  charges: NormalizedStockTransferCharges;
  revision: number;
  lastRequest: { id: string; digest: string };
};
