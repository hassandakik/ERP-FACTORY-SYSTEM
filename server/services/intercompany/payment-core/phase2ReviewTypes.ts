export type Supplier = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  taxId: string | null;
  active: boolean;
  deleted: boolean;
};
export type Po = {
  id: number;
  companyId: number;
  containerId: number;
  poNumber: string;
  supplierId: number;
  voucherId: number | null;
  currency: string;
  itemsTotal: string | null;
  freight: string | null;
  surcharge: string | null;
  fumigation: string | null;
  documentCharges: string | null;
  otherCharges: string | null;
  discount: string | null;
  freightPaidBy: string | null;
  freightParentAccountId: number | null;
  freightOwnAccountId: number | null;
};
export type Voucher = {
  id: number;
  companyId: number;
  voucherNumber: string;
  voucherType: string;
  voucherDate: string;
  effectiveDate: string | null;
  description: string | null;
  currency: string;
  totalAmount: string | null;
  optional: boolean;
  deletedAt: Date | null;
  reversalOfVoucherId: number | null;
};
export type Entry = {
  id: number;
  companyId: number;
  voucherId: number;
  ledgerAccountId: number | null;
  supplierId: number | null;
  bankAccountId: number | null;
  fixedAssetId: number | null;
  employeeId: number | null;
  customerId: number | null;
  factorySupplierId: number | null;
  debitAmount: string | null;
  creditAmount: string | null;
  baseDebitAmount: string | null;
  baseCreditAmount: string | null;
  transactionCurrency: string | null;
  narration: string | null;
};
export type Account = {
  id: number;
  companyId: number;
  name: string;
  accountType: string;
  active: boolean;
  deletedAt: Date | null;
};
export type Link = {
  id: number;
  sourceCompanyId: number;
  sourceLedgerAccountId: number;
  destCompanyId: number;
  destLedgerAccountId: number;
  active: boolean;
};
export type Marker = {
  companyId: number;
  voucherId: number;
  sourceType: string;
  sourceId: string;
  idempotencyKey: string;
};
export type Documents = {
  supplierMasters: readonly Supplier[];
  pos: readonly Po[];
  physical: readonly {
    id: number;
    companyId: number;
    containerNumber: string;
    status: string;
    deleted: boolean;
    offloadDate: string | null;
  }[];
  voucherRows: readonly Voucher[];
  entries: readonly Entry[];
  ledgerMasters: readonly Account[];
  settings: readonly { companyId: number; parentCreditAccountId: number | null }[];
  links: readonly Link[];
  parentMarkers: readonly Marker[];
  policies: readonly { destinationSupplierId: number | null; destinationCompanyId: number }[];
};
export type Balance = {
  supplierId: number;
  total: string;
  matchCandidates: readonly { supplierId: number; reason: string; conflictingTaxIds: boolean }[];
  balanceByPostingCompany: readonly {
    companyId: number;
    canonical: string;
    byCurrency: readonly { currency: string; debit: string; credit: string }[];
  }[];
};
