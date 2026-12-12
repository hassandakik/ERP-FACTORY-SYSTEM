// Extracted from ./creditNoteCreate.ts
import { type NoteType } from "../creditNoteInventory";

type Amount = string | number;

/** One line of a note as the route receives it (a JSON body, checked below). */
export type CreditNoteLineBody = {
  stockItemId: number;
  locationId: number;
  quantity: Amount;
  refundRate: Amount;
  rate?: Amount;
  inventoryCost: Amount;
  originalCurrencyRate?: number | null;
};

/** A note as the route receives it (POST and PATCH /api/credit-notes). */
export type CreditNoteBody = {
  noteType?: NoteType;
  voucherDate?: string;
  cashAccountId?: number;
  cashAccountType?: string;
  description?: string | null;
  items?: CreditNoteLineBody[];
  currency?: string | null;
  exchangeRate?: Amount | null;
};
