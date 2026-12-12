/** Item information for the read-only Daybook view. Financial amounts stay in the ledger. */
export interface VoucherNoteItem {
  id: number;
  stockItemId: number;
  stockItemName: string | null;
  stockItemCode: string | null;
  locationName: string | null;
  quantity: string;
  uom: string | null;
}

export function showVoucherNoteItems(companyCode: string | undefined, voucherType: string) {
  return companyCode === "JNAH" && (voucherType === "Credit Note" || voucherType === "Debit Note");
}
