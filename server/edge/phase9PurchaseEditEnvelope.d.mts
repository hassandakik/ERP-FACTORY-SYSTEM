export declare const PHASE9_PURCHASE_EDIT_KIND: "voucher.purchase-edit.v1";
export declare const PHASE9_PURCHASE_CHANGED_CONFLICT: "PHASE9_PURCHASE_CHANGED";

export type Phase9PurchaseEditItem = {
  stockItemId: number | null;
  itemName: string;
  quantity: string;
  rate: string;
};

export type Phase9PurchaseEditEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  voucherId: number;
  beforeSha256: string;
  editedOn: string;
  /** null voucherDate / description: unchanged (the live route's "not sent"). */
  purchase: { voucherDate: string | null; description: string | null; items: Phase9PurchaseEditItem[] };
};

export type Phase9PurchaseEditPayload = Phase9PurchaseEditEvidence & { kind: typeof PHASE9_PURCHASE_EDIT_KIND };

export declare class Phase9PurchaseEditRefusal extends Error {
  constructor(code: string);
}

export declare function phase9PurchaseEditEnvelope(evidence: Phase9PurchaseEditEvidence): Phase9PurchaseEditPayload;
