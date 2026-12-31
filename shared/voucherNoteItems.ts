import { hasCompanyRule, type CompanyRules } from "./companyRules";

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

export function showVoucherNoteItems(
  company: { specialRules?: CompanyRules | null } | null | undefined,
  voucherType: string
) {
  return voucherType === "Credit Note" || (voucherType === "Debit Note" && hasCompanyRule(company, "debit_note_items"));
}
