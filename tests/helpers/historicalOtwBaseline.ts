/** Smallest reviewed baseline with one directly owned and one subsidiary container in transit. */
import type { CutoverBaseline } from "../../server/services/intercompany/payment-core/supplierTransferPlan";
import {
  prepareHistoricalOtwPlan,
  type HistoricalOtwRequest,
} from "../../server/services/intercompany/payment-core/prepareHistoricalOtwPlan";

export const PROPERTIES = 10;
export const ERP = 11;
export const CHILD = 12;
type Nullable<T, N> = Omit<T, keyof N> & N;

const company = (id: number, companyType: string, parentCompanyId: number | null) => ({
  id,
  companyType,
  parentCompanyId,
  active: true,
  baseCurrency: "USD",
});
export const account = (id: number, companyId: number, code: string, accountType: string) => ({
  id,
  companyId,
  code,
  accountType,
  active: true,
  deletedAt: null as Date | null,
});
export const supplier = (id: number, companyId: number, code: string) => ({
  id,
  companyId,
  code,
  name: code,
  taxId: null as string | null,
  active: true,
  deleted: false,
  openingCurrency: null as string | null,
});
export const voucher = (
  id: number,
  companyId: number,
  voucherType: string,
  voucherNumber: string,
  totalAmount = "100.00"
) => ({
  id,
  companyId,
  voucherType,
  voucherNumber,
  totalAmount,
  optional: false,
  deletedAt: null as Date | null,
  reversalOfVoucherId: null as number | null,
  currency: "USD",
  voucherDate: "2026-01-01",
  effectiveDate: null as string | null,
  description: null as string | null,
});
type Target = { ledgerAccountId?: number; supplierId?: number };
export const entry = (
  companyId: number,
  voucherId: number,
  target: Target,
  debitAmount: string,
  creditAmount: string
) => ({
  companyId,
  voucherId,
  bankAccountId: null as number | null,
  fixedAssetId: null,
  employeeId: null,
  customerId: null,
  factorySupplierId: null,
  debitAmount: debitAmount as string | null,
  creditAmount: creditAmount as string | null,
  baseDebitAmount: null as string | null,
  baseCreditAmount: null as string | null,
  transactionCurrency: null as string | null,
  narration: null as string | null,
  ledgerAccountId: target.ledgerAccountId ?? null,
  supplierId: target.supplierId ?? null,
});
const po = (id: number, companyId: number, containerId: number, voucherId: number) => ({
  id,
  companyId,
  containerId,
  voucherId,
  poNumber: `PO-${id}`,
  supplierId: 7,
  status: "Open",
  currency: "USD",
  itemsTotal: "90.00" as string | null,
  freight: "10.00" as string | null,
  surcharge: null as string | null,
  fumigation: null,
  documentCharges: null,
  discount: null as string | null,
  otherCharges: null,
  freightPaidBy: "supplier",
  freightOwnAccountId: null as number | null,
  freightParentAccountId: null as number | null,
  nativeLineCount: null as number | null,
  historicalExchangeRate: null as string | null,
});
const container = (id: number, companyId: number | null) => ({
  id,
  companyId,
  supplierId: 7,
  containerNumber: `CONT${id}`,
  status: "OTW",
  deleted: false,
  offloadDate: null as string | null,
  itemsTotal: "90.00" as string | null,
  chargesTotal: "10.00" as string | null,
  grandTotal: "100.00" as string | null,
});
const policy = (id: number, destinationCompanyId: number, git: number, destinationSupplierId: number) => ({
  id,
  version: 1,
  sourceCompanyId: PROPERTIES,
  destinationCompanyId,
  relationshipType: "container_trade",
  tradeEnabled: true,
  baseCurrency: "USD",
  sourceReceivableAccountId: 80 as number | null,
  sourcePurchaseAccountId: 81 as number | null,
  sourceSalesAccountId: 82 as number | null,
  sourceCostAccountId: 83 as number | null,
  destinationGitAccountId: git as number | null,
  destinationSupplierId: destinationSupplierId as number | null,
});
const poLine = (id: number, poId: number, stockItemId: number) => ({
  line: {
    id,
    poId,
    stockItemId,
    itemName: "Blanket",
    quantity: "9",
    rate: "10",
    lineTotal: "90.00",
    nativeRate: null as string | null,
    nativeLineTotal: null as string | null,
  },
});
const stockItem = (id: number, companyId: number, code: string, name: string) => ({
  id,
  companyId,
  code,
  name,
  uom: "BALE",
  active: true,
  deletedAt: null as Date | null,
  stockGroupId: null as number | null,
  categoryId: null as number | null,
});
export const balance = (companyId: number, canonical: string) => ({
  companyId,
  canonical,
  recomputed: canonical,
  byCurrency: [{ currency: "USD", debit: "0", credit: "0" }],
});
export const supplierRow = (supplierId: number, ownerCompanyId: number, total: string) => ({
  supplierId,
  ownerCompanyId,
  total,
  balanceByPostingCompany: [balance(ownerCompanyId, total)],
  matchCandidates: [] as { targetSupplierId: number }[],
});
type Reference = { containerId: number };

const documents = () => ({
  physical: [container(30, ERP), container(31, CHILD)] as Nullable<
    ReturnType<typeof container>,
    { companyId: number | null }
  >[],
  pos: [po(40, ERP, 30, 50), po(41, CHILD, 31, 51)] as Nullable<ReturnType<typeof po>, { voucherId: number | null }>[],
  policies: [policy(1, ERP, 60, 90), policy(2, CHILD, 72, 91)],
  ledgerMasters: [
    account(60, ERP, "GIT", "Asset"),
    account(61, ERP, "PURCHASES", "Expense"),
    account(63, ERP, "CHILD", "Asset"),
    account(70, CHILD, "PURCHASES", "Expense"),
    account(71, CHILD, "PARENT", "Liability"),
    account(72, CHILD, "GIT", "Asset"),
    account(80, PROPERTIES, "RECEIVABLE", "Asset"),
    account(81, PROPERTIES, "PURCHASES", "Expense"),
    account(82, PROPERTIES, "SALES", "Income"),
    account(83, PROPERTIES, "COST", "Cost of sales"),
  ],
  supplierMasters: [
    supplier(7, ERP, "MILL"),
    supplier(90, ERP, "PROP"),
    supplier(91, CHILD, "PROP"),
    supplier(95, PROPERTIES, "OTHER"),
  ],
  voucherRows: [
    voucher(50, ERP, "Purchase", "P-50"),
    voucher(51, CHILD, "Purchase", "P-51"),
    voucher(52, ERP, "Journal", "IC-12-PO-41-1"),
  ],
  entries: [
    entry(ERP, 50, { ledgerAccountId: 60 }, "100.00", "0"),
    entry(ERP, 50, { supplierId: 7 }, "0", "100.00"),
    entry(CHILD, 51, { ledgerAccountId: 70 }, "100.00", "0"),
    entry(CHILD, 51, { ledgerAccountId: 71 }, "0", "100.00"),
    entry(ERP, 52, { ledgerAccountId: 63 }, "100.00", "0"),
    entry(ERP, 52, { supplierId: 7 }, "0", "100.00"),
  ],
  parentMarkers: [
    {
      companyId: ERP,
      sourceId: `${CHILD}:PO-41:parent-intercompany`,
      sourceType: "po-import",
      voucherId: 52,
      idempotencyKey: `infra:po-import:${CHILD}:PO-41:parent-intercompany`,
    },
  ],
  postingMarkers: [] as { companyId: number; voucherId: number; sourceType: string; sourceId: string }[],
  inventoryCutovers: [
    { companyId: ERP, cutover: null as string | null },
    { companyId: CHILD, cutover: null as string | null },
  ],
  settings: [{ companyId: CHILD, parentCreditAccountId: 71 }],
  links: [
    { sourceCompanyId: ERP, destCompanyId: CHILD, sourceLedgerAccountId: 63, destLedgerAccountId: 71, active: true },
  ],
  lines: [poLine(1, 40, 5), poLine(2, 41, 6)],
  charges: [
    { containerId: 30, ledgerAccountId: null as number | null, amount: "10.00" },
    { containerId: 31, ledgerAccountId: null as number | null, amount: "10.00" },
  ],
  stockCatalog: [stockItem(5, ERP, "0012", "Blanket"), stockItem(6, CHILD, "0013", "Pillow")],
  stockAliases: [] as { companyId: number; stockItemId: number; aliasCode: string }[],
  stockGroups: [] as {
    id: number;
    companyId: number;
    code: string;
    name: string;
    active: boolean;
    deletedAt: Date | null;
  }[],
  stockCategories: [] as { id: number; companyId: number; name: string; active: boolean }[],
  receipts: [] as Reference[],
  sales: [] as Reference[],
  freight: [] as Reference[],
  freightPayments: [] as Reference[],
  attachedDocuments: [] as Reference[],
  trades: [] as { physicalContainerId: number }[],
});
export const historicalOtwData = () => ({
  propertiesCompanyId: PROPERTIES,
  erpCompanyId: ERP,
  asOf: "2026-02-01",
  topology: [
    company(PROPERTIES, "properties", null),
    company(ERP, "erp", null),
    company(CHILD, "erp", ERP),
    company(20, "supplier_partner", ERP),
  ],
  documents: documents(),
  controls: [] as { ledger: { kind: string; id: number | null; closing: string; historicalBaseClosing: string }[] }[],
  analysis: {
    supplierRows: [supplierRow(7, ERP, "-200.00"), supplierRow(90, ERP, "0.00"), supplierRow(95, PROPERTIES, "0.00")],
    internalSupplierIds: [90],
    issues: [] as { code: string; supplierId?: number }[],
    duplicateIdentityCandidates: [] as { markers: { voucherId: number }[] }[],
    closedCompanyIds: [] as number[],
    historicalOtwGroupPreflight: {
      rows: [
        { containerId: 30, historyOnly: false, alreadyLinked: false },
        { containerId: 31, historyOnly: false, alreadyLinked: false },
        { containerId: 99, historyOnly: true, alreadyLinked: false },
      ],
    },
  },
  phase2Review: {
    supplierReview: [
      { sourceSupplierId: 7, partnerCompanyIds: [] as number[], partnerJournalCompanyIds: [] as number[] },
    ],
    parentReview: [
      {
        poId: 41,
        companyId: CHILD,
        status: "recorded",
        originalParentCompanyId: ERP as number | null,
        parentVoucherId: 52 as number | null,
        parentReceivableAccountId: 63 as number | null,
        candidates: [{ voucherId: 52, receivableAccountId: 63, recorded: true, containerEvidence: true }],
        landed: "100.00",
        localCorrectionReviewRequired: false,
        containerNumber: "CONT31" as string | null,
      },
    ],
  },
});
export type HistoricalOtwData = ReturnType<typeof historicalOtwData>;
export const parentProof = { voucherId: 52, receivableAccountId: 63, evidence: "Signed parent journal" };
export const otwRequest = (change: Partial<HistoricalOtwRequest> = {}): HistoricalOtwRequest => ({
  baselineDigest: "digest",
  postingDate: "2026-02-01",
  reason: "Reviewed centralization",
  mappings: [{ sourceSupplierId: 7, action: "create", targetSupplierId: null, evidence: "Supplier statement" }],
  containerIds: [30, 31],
  confirmations: [
    { containerId: 30, cost: "100.00", evidence: "Original invoice" },
    { containerId: 31, cost: "100.00", evidence: "Original invoice", parentProof },
  ],
  ...change,
});
export type OtwChange = (data: HistoricalOtwData) => void;
/** Prepare the plan after one change to the reviewed data. */
export function prepareOtw(
  change: OtwChange = () => undefined,
  request: Partial<HistoricalOtwRequest> = {},
  prior: number[] = []
) {
  const data = historicalOtwData();
  change(data);
  const baseline: CutoverBaseline = JSON.parse(JSON.stringify({ digest: "digest", data }));
  return prepareHistoricalOtwPlan(baseline, otwRequest(request), [], prior).data;
}
