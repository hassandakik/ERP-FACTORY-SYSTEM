export type Money = string | null;
export type Line = {
  companyId: number;
  voucherId: number;
  ledgerAccountId: number | null;
  supplierId: number | null;
  bankAccountId: number | null;
  fixedAssetId: number | null;
  employeeId: number | null;
  customerId: number | null;
  factorySupplierId: number | null;
  debitAmount: Money;
  creditAmount: Money;
  baseDebitAmount: Money;
  baseCreditAmount: Money;
  transactionCurrency: string | null;
  narration?: string | null;
};
export type Account = { id: number; companyId: number; code: string; active: boolean; deletedAt: Date | null };
export type Po = {
  id: number;
  companyId: number;
  containerId?: number;
  supplierId: number;
  voucherId: number | null;
  currency: string;
  freightPaidBy: string | null;
  freight: Money;
  freightOwnAccountId: number | null;
  freightParentAccountId: number | null;
  nativeLineCount: number | null;
  historicalExchangeRate: Money;
};
export type Evidence = {
  inventoryCutovers: readonly { companyId: number; cutover: unknown }[];
  pos: readonly { id: number; voucherId: number | null }[];
  supplierMasters: readonly { id: number; companyId: number }[];
  ledgerMasters: readonly Account[];
  voucherRows: readonly {
    id: number;
    companyId: number;
    voucherType: string;
    voucherNumber: string;
    optional: boolean;
    deletedAt: Date | null;
    reversalOfVoucherId: number | null;
    currency: string;
    voucherDate: string;
    effectiveDate: string | null;
    totalAmount: Money;
    description?: string | null;
  }[];
  entries: readonly Line[];
  postingMarkers: readonly { companyId: number; sourceType: string; sourceId: string }[];
  parentMarkers: readonly { sourceId: string }[];
};

export type SubsidiaryEvidence = Omit<Evidence, "pos" | "ledgerMasters" | "parentMarkers"> & {
  pos: readonly { id: number; companyId: number; poNumber: string; voucherId: number | null }[];
  ledgerMasters: readonly (Account & { accountType: string })[];
  physical?: readonly { id: number; companyId: number; containerNumber: string }[];
  settings: readonly { companyId: number; parentCreditAccountId: number | null }[];
  links: readonly {
    sourceCompanyId: number;
    destCompanyId: number;
    sourceLedgerAccountId: number;
    destLedgerAccountId: number;
    active: boolean;
  }[];
  parentMarkers: readonly {
    companyId: number;
    sourceId: string;
    sourceType: string;
    voucherId: number;
    idempotencyKey: string;
  }[];
};
export type Phase2ParentCandidate = {
  poId: number;
  companyId: number;
  status: string;
  originalParentCompanyId: number | null;
  parentVoucherId: number | null;
  parentReceivableAccountId: number | null;
  candidates: readonly {
    voucherId: number;
    receivableAccountId: number;
    recorded: boolean;
    containerEvidence: boolean;
  }[];
};
export type HistoricalParentProof = {
  voucherId: number;
  receivableAccountId: number;
  evidence: string;
  localCorrectionVoucherIds?: number[];
  previousContainerNumber?: string;
};
