import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import type { PeriodicHoldStock } from "./periodicLinkedReceiptStockHoldTx";

export type Current = {
  tradeId: number;
  relationshipId: number;
  sourceCompanyId: number;
  containerId: number;
  originalPostingDate: string;
  locationId: number;
  basis: string;
  state: "active" | "suspended";
  version: number;
  hold: boolean;
  postingDate: string | null;
  heldPostingDate: string | null;
  localChargeVoucherId: number | null;
  chargeGeneration: string | null;
  chargedExcelReceipt: boolean;
  heldOptionalVoucherIds: unknown;
  stockHold: { stockApplied?: boolean; stockDay?: string; stock?: PeriodicHoldStock[] } | null;
};

type HoldInput = {
  companyId: number;
  receiptId: number;
  expectedVersion: number;
  expectedPostingDate?: string;
  businessDate?: string;
  actor: { userId: string; reason: string };
};
type HoldState = Current;
type HoldStockInput = ReturnType<typeof holdBasics>["stockInput"];

export function assertHoldReason(actor: HoldInput["actor"]) {
  if (!actor.userId?.trim() || actor.reason.trim().length < 3 || actor.reason.length > 1000) {
    throw new Error("A reason is required");
  }
}

export function assertHoldStateCurrent(current: HoldState, input: HoldInput) {
  if (current.chargedExcelReceipt) {
    throw new LinkedReceiptCorrectionBlocked(
      "LINKED_RECEIPT_HOLD_STATE",
      "This offload has capitalized local charges. Stock and its payment vouchers must be corrected together."
    );
  }
  if (current.version !== input.expectedVersion)
    throw new LinkedReceiptCorrectionBlocked(
      "LINKED_RECEIPT_HOLD_STATE",
      "Linked receipt changed; refresh the offload and try again"
    );
  if (
    input.expectedPostingDate &&
    input.expectedPostingDate !== (current.postingDate ?? current.heldPostingDate ?? current.originalPostingDate)
  ) {
    throw new LinkedReceiptCorrectionBlocked(
      "LINKED_RECEIPT_HOLD_STATE",
      "The linked offload date changed; refresh the offload and try again"
    );
  }
}

export function holdBasics(input: HoldInput, current: HoldState, version: number) {
  const stockInput = input.businessDate
    ? {
        companyId: input.companyId,
        receiptId: input.receiptId,
        day: input.businessDate,
        version,
        locationId: current.locationId,
        actor: input.actor,
      }
    : null;
  const priorHeldIds = Array.isArray(current.heldOptionalVoucherIds)
    ? current.heldOptionalVoucherIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)
    : [];
  const base = {
    mode: "hold",
    version,
    receiptId: input.receiptId,
    tradeId: current.tradeId,
    destinationCompanyId: input.companyId,
    originalPostingDate: current.originalPostingDate,
    reason: input.actor.reason,
    stock: [],
    journals: [],
  };
  return { stockInput, priorHeldIds, base };
}

export function suspendHoldAllowed(
  current: HoldState,
  periodic: boolean,
  stockInput: HoldStockInput,
  alreadyStockHeld: boolean
) {
  const completingOldHold = periodic && current.state === "suspended" && current.hold && !alreadyStockHeld;
  if (current.state !== "active" && !completingOldHold)
    throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", "This linked offload is already suspended");
  if (periodic && (!stockInput || (current.version > 1 && !current.hold))) {
    throw new LinkedReceiptCorrectionBlocked(
      "LINKED_RECEIPT_HOLD_STATE",
      "This periodic receipt requires a current stock-hold date and compatible lifecycle"
    );
  }
  return completingOldHold;
}

export function assertRestorableHold(
  current: HoldState,
  periodic: boolean,
  stockInput: HoldStockInput,
  alreadyStockHeld: boolean
) {
  if (current.state !== "suspended" || !current.hold || !current.heldPostingDate) {
    throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", "This linked offload is not on hold");
  }
  const pastStock = current.stockHold;
  if (alreadyStockHeld && (!periodic || !stockInput || !pastStock?.stockDay || !Array.isArray(pastStock.stock))) {
    throw new Error("The archived inventory hold cannot be restored");
  }
}
