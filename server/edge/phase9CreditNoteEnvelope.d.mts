export declare const PHASE9_CREDIT_NOTE_CREATE_KIND: "credit-note.create.v1";

export type Phase9CreditNoteItem = {
  stockItemId: number;
  locationId: number;
  quantity: string;
  refundRate: string;
  inventoryCost: string;
  originalCurrencyRate: string | null;
};

export type Phase9CreditNoteInputs = {
  noteType: "Credit Note" | "Debit Note";
  voucherDate: string;
  cashAccountId: number;
  cashAccountType: "ledger" | "bank";
  description: string | null;
  currency: string | null;
  exchangeRate: string | null;
  items: Phase9CreditNoteItem[];
};

export type Phase9CreditNoteCreateEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  localVoucherId: number;
  note: Phase9CreditNoteInputs;
};

export type Phase9CreditNoteCreatePayload = Phase9CreditNoteCreateEvidence & {
  kind: typeof PHASE9_CREDIT_NOTE_CREATE_KIND;
};

export declare class Phase9CreditNoteRefusal extends Error {
  constructor(code: string);
}

export declare function phase9CreditNoteCreateEnvelope(
  evidence: Phase9CreditNoteCreateEvidence
): Phase9CreditNoteCreatePayload;
