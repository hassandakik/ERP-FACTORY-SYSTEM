import { MoneyDecimal, sumMoney } from "../../../../lib/money";
import type { ComparisonBale, ComparisonScan, ComparisonTrip } from "./loadingDispatchComparison";

export type FinancialTripStatus = "DRAFT" | "POSTED" | "REVERSED" | "CONSOLIDATED" | "MISSING";
export interface OrderFinancialTripEvidence {
  dispatchId: string;
  status: FinancialTripStatus;
  revision: number;
  financialId: string | null;
  postingId: string | null;
  postingVerified: boolean;
  sourceFingerprint: string | null;
  goodsSubtotal: string;
  billableChargesTotal: string;
  discountTotal: string;
  customerTotal: string;
  exportedPoNumber: string | null;
  exportedAt: string | null;
  financialBales: Array<{
    baleId: number;
    baleReference: string;
    articleCode: string;
    weightKg: string;
    lineTotal: string;
  }>;
}
export interface OrderReconciliationInput {
  companyId: number;
  orderId: number;
  status: string;
  deleted: boolean;
  invoiceNumber: string | null;
  loaded: ComparisonBale[];
  scans: ComparisonScan[];
  trips: ComparisonTrip[];
  financials: OrderFinancialTripEvidence[];
  orderCharges: Array<{ id: number; name: string; amount: string }>;
}
export interface OrderReconciliationTrip {
  dispatchId: string;
  dispatchNumber: number;
  physicalStatus: string;
  financialStatus: FinancialTripStatus;
  postingId: string | null;
  financialId: string | null;
  revision: number;
  physicallyScannedBales: number;
  postedBales: number;
  goodsSubtotal: string;
  billableChargesTotal: string;
  discountTotal: string;
  customerTotal: string;
  erpPoFileStatus: "GENERATED_NOT_CONFIRMED_IMPORTED" | "NOT_GENERATED";
  exportedPoNumber: string | null;
}
export interface OrderReconciliationResult {
  fingerprint: string;
  ready: boolean;
  blockingReasons: string[];
  summary: {
    originalLoadedBales: number;
    physicallyScannedBales: number;
    signedFinancialBales: number;
    unshippedBales: number;
    unexpectedScans: number;
    duplicateScans: number;
    goodsSubtotal: string;
    billableChargesTotal: string;
    discountTotal: string;
    customerTotal: string;
    existingOrderChargeTotal: string;
    tripCount: number;
    postedTrips: number;
    openTrips: number;
  };
  missingBales: ComparisonBale[];
  unexpectedScans: ComparisonScan[];
  duplicateScans: ComparisonScan[];
  trips: OrderReconciliationTrip[];
  includedPostingIds: string[];
  warnings: string[];
}
export class OrderReconciliationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409
  ) {
    super(message);
    this.name = "OrderReconciliationError";
  }
}
const fail = (code: string, message: string): never => {
  throw new OrderReconciliationError(code, message);
};
export function safeMoney(s: string): string {
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(s))
    fail("RECONCILIATION_INVALID_AMOUNT", "Financial posting has an invalid monetary amount");
  return new MoneyDecimal(s).toFixed(2);
}
function kg(value: string | number): string {
  const v = String(value);
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/.test(v)) fail("RECONCILIATION_INVALID_KG", "Trip bale has invalid KG");
  return new MoneyDecimal(v).toFixed(3);
}
const canonicalArticle = (article: string) => article.trim().toUpperCase();
export function amount(value: string) {
  return new MoneyDecimal(safeMoney(value));
}
export function addPurchaseOrderWarning(tr: OrderReconciliationTrip[], warnings: string[]) {
  if (tr.some((t) => t.erpPoFileStatus === "NOT_GENERATED")) {
    warnings.push(
      "Some Factory trip PO Excel files have not been generated. ERP imports are manual and are not confirmed by this Factory-only preview."
    );
  } else if (tr.length) {
    warnings.push("Generated PO files do not prove ERP actually imported or posted each truck. Verify in Normal ERP.");
  }
}

export function checkGoodsSubtotal(
  f: OrderFinancialTripEvidence | undefined,
  financialBales: { baleId: number; baleReference: string; articleCode: string; weightKg: string; lineTotal: string }[],
  issues: Set<string>
) {
  if (f && !sumMoney(financialBales.map((b) => safeMoney(b.lineTotal))).eq(amount(f.goodsSubtotal))) {
    issues.add("Signed trip line totals do not match financially posted goods");
  }
  if (f && !amount(f.goodsSubtotal).plus(f.billableChargesTotal).minus(f.discountTotal).eq(amount(f.customerTotal))) {
    issues.add("Financial trip customer total does not reconcile with charges and discounts");
  }
}

export function compareSignedScans(
  scansForTrip: ComparisonScan[],
  signedMap: Map<number, OrderFinancialTripEvidence["financialBales"][number]>,
  loaded: Map<number, ComparisonBale>,
  issues: Set<string>
) {
  for (const scan of scansForTrip) {
    const frozen = signedMap.get(scan.baleId);
    if (
      !frozen ||
      frozen.baleReference !== scan.baleReference ||
      canonicalArticle(frozen.articleCode) !== canonicalArticle(scan.articleCode) ||
      kg(frozen.weightKg) !== kg(scan.weightKg) ||
      !loaded.has(scan.baleId)
    ) {
      issues.add("Signed financial bales do not match the original order and physical scans");
    }
  }
}

export function indexSignedBales(
  f: OrderFinancialTripEvidence | undefined,
  postingIds: string[],
  issues: Set<string>,
  billedBaleIds: Set<number>,
  scansForTrip: ComparisonScan[]
) {
  if (f?.postingId) postingIds.push(f.postingId);
  if (f && ["POSTED", "CONSOLIDATED"].includes(f.status) && !f.postingVerified) {
    issues.add("A financially posted trip has missing, reversed or inconsistent source vouchers");
  }
  const financialBales = f?.financialBales ?? [];
  const signedMap = new Map<number, OrderFinancialTripEvidence["financialBales"][number]>();
  for (const b of financialBales) {
    if (signedMap.has(b.baleId) || billedBaleIds.has(b.baleId))
      issues.add("A signed financial bale appears more than once");
    signedMap.set(b.baleId, b);
    billedBaleIds.add(b.baleId);
  }
  if (financialBales.length !== scansForTrip.length)
    issues.add("Physical scan count differs from financially posted bales");
  return { financialBales, signedMap };
}

export function checkFinancialPosting(f: OrderFinancialTripEvidence | undefined, issues: Set<string>) {
  if (
    !f ||
    !["POSTED", "CONSOLIDATED"].includes(f.status) ||
    !f.sourceFingerprint ||
    !/^[a-f0-9]{64}$/.test(f.sourceFingerprint) ||
    !f.postingId ||
    !/^[1-9][0-9]*$/.test(f.postingId) ||
    f.revision < 1
  )
    issues.add("Every physically closed trip must have one valid financial POST");
}

export function checkScannedBales(
  input: OrderReconciliationInput,
  loaded: Map<number, ComparisonBale>,
  tripMap: Map<string, ComparisonTrip>,
  issues: Set<string>
) {
  const scanned = new Map<number, ComparisonScan>();
  const duplicateScans: ComparisonScan[] = [];
  const unexpectedScans: ComparisonScan[] = [];
  for (const scan of input.scans) {
    if (scanned.has(scan.baleId)) duplicateScans.push(scan);
    else scanned.set(scan.baleId, scan);
    const loadedBale = loaded.get(scan.baleId);
    if (!loadedBale || !tripMap.has(scan.dispatchId)) {
      unexpectedScans.push(scan);
    } else if (
      loadedBale.baleReference !== scan.baleReference ||
      canonicalArticle(loadedBale.articleCode) !== canonicalArticle(scan.articleCode) ||
      kg(loadedBale.weightKg) !== kg(scan.weightKg)
    ) {
      unexpectedScans.push(scan);
    }
  }
  if (duplicateScans.length) issues.add("A bale was scanned on more than one truck");
  if (unexpectedScans.length) issues.add("Unexpected, missing-from-loading, or changed scanned bale references");
  return { scanned, duplicateScans, unexpectedScans };
}

export function indexPhysicalDispatches(input: OrderReconciliationInput, issues: Set<string>) {
  if (!input.trips.length) issues.add("Create and close at least one physical dispatch trip");
  const tripMap = new Map<string, ComparisonTrip>();
  for (const trip of input.trips) {
    if (tripMap.has(trip.id)) issues.add("Repeated physical dispatch trip ID");
    tripMap.set(trip.id, trip);
    if (trip.status !== "CLOSED") issues.add("Every dispatch trip must be physically closed");
  }
  const loaded = new Map<number, ComparisonBale>();
  for (const bale of input.loaded) {
    if (!Number.isSafeInteger(bale.baleId) || bale.baleId <= 0 || loaded.has(bale.baleId)) {
      issues.add("Pending Loading contains repeated or invalid bale identifiers");
    }
    loaded.set(bale.baleId, bale);
  }
  return { tripMap, loaded };
}

export function initializeOrderReview(input: OrderReconciliationInput) {
  if (![input.companyId, input.orderId].every((v) => Number.isSafeInteger(v) && v > 0))
    fail("RECONCILIATION_ID_INVALID", "Invalid company or order");
  const issues = new Set<string>();
  const warnings: string[] = [];
  if (input.deleted || !["LOADING", "PENDING_VERIFICATION"].includes(input.status) || input.invoiceNumber) {
    issues.add("Order must be active and not already invoiced");
  }
  return { issues, warnings };
}
