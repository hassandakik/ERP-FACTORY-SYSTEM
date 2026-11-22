export declare const PHASE9_VOUCHER_REVERSAL_KIND: "voucher.reversal.v1";
export declare const PHASE9_REVERSAL_CHANGED_CONFLICT: "PHASE9_REVERSAL_CHANGED";

export type Phase9ReversalVoucherRef =
  { origin: "lan"; localVoucherId: number } | { origin: "cloud"; voucherId: number };

export type Phase9VoucherReversalEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  /** The PC's own id for the reversal voucher it posted. */
  localVoucherId: number;
  voucherRef: Phase9ReversalVoucherRef;
  beforeSha256: string;
  mode: "reverse" | "exact";
  reversal: { reversalDate: string | null; reason: string | null; description: string | null };
};

export type Phase9VoucherReversalPayload = Phase9VoucherReversalEvidence & {
  kind: typeof PHASE9_VOUCHER_REVERSAL_KIND;
};

export declare class Phase9VoucherReversalRefusal extends Error {
  constructor(code: string);
}

export declare function phase9VoucherReversalEnvelope(
  evidence: Phase9VoucherReversalEvidence
): Phase9VoucherReversalPayload;
