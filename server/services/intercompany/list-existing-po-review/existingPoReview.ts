export type ExistingPoEvidence = {
  hasTradeHistory: boolean;
  usesPropertiesSupplier: boolean;
  containerOwnedByErp: boolean;
  containerDeleted: boolean;
  supplierActive: boolean;
  purchaseVoucherValid: boolean;
  purchaseVoucherReversed: boolean;
  poStatus: string;
  containerStatus: string | null;
  offloadDate: string | null;
  hasOffloadEvidence: boolean;
  siblingPoCount: number;
  lineCount: number;
  currency: string;
  hasHistoricalFx: boolean;
  freightPaidBy: string | null;
  baseCost: string | null;
  voucherTotal: string | null;
};

export type ExistingPoReviewCategory =
  | "already-linked"
  | "possible-centralized"
  | "evidence-review"
  | "received-review"
  | "group-review"
  | "fx-review"
  | "charge-review"
  | "unreceived-review";

function cents(value: string | null): bigint | null {
  if (value === null) return null;
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const magnitude = BigInt(match[2]) * 100n + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -magnitude : magnitude;
}

/** Discovery only. Even an unreceived candidate needs a complete payment and ledger audit. */
export function classifyExistingPo(e: ExistingPoEvidence): ExistingPoReviewCategory {
  if (e.hasTradeHistory) return "already-linked";
  if (e.usesPropertiesSupplier) return "possible-centralized";
  const baseCost = cents(e.baseCost);
  const voucherTotal = cents(e.voucherTotal);
  if (getOwnedContainer(e, baseCost) || voucherTotal === null || voucherTotal <= 0n) {
    return "evidence-review";
  }
  if (e.offloadDate || e.hasOffloadEvidence || e.containerStatus !== "OTW") return "received-review";
  if (e.siblingPoCount > 1) return "group-review";
  if (e.currency !== "USD" || e.hasHistoricalFx) return "fx-review";
  if (e.freightPaidBy !== "supplier" || baseCost !== voucherTotal) return "charge-review";
  return "unreceived-review";
}

/** The owner approved OTW-only operational conversion. Other PO history remains in place. */
export function existingPoTransferScope(
  evidence: Pick<ExistingPoEvidence, "containerStatus" | "offloadDate" | "hasOffloadEvidence" | "containerDeleted">,
  review: ExistingPoReviewCategory
): "otw-review" | "history-only" | "held" {
  if (evidence.offloadDate || evidence.hasOffloadEvidence || evidence.containerStatus === "OFFLOADED") {
    return "history-only";
  }
  if (evidence.containerStatus !== "OTW" || evidence.containerDeleted) return "held";
  return review === "unreceived-review" ? "otw-review" : "held";
}

function getOwnedContainer(e: ExistingPoEvidence, baseCost: bigint | null) {
  return (
    !e.containerOwnedByErp ||
    e.containerDeleted ||
    !e.supplierActive ||
    !e.purchaseVoucherValid ||
    e.purchaseVoucherReversed ||
    e.poStatus !== "Open" ||
    e.lineCount < 1 ||
    e.siblingPoCount < 1 ||
    baseCost === null ||
    baseCost <= 0n
  );
}
