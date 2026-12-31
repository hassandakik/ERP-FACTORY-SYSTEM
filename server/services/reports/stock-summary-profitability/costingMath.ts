import { sumMoney, toMoney } from "../../../lib/money";
import { classifyMovement, type ScopedMovement } from "./inwardsMath";
import { salesEvidence } from "./outwardsMath";

export type CostAccountingBasis = "periodic" | "perpetual" | "supplier-partner" | "unsupported-commercial";
export type CostingContext = {
  companyType: string | null;
  /** Active cutover only; no assumed or planned cutover date. */
  effectiveFrom: string | null;
  startDate: string;
  endDate: string;
};

export function costAccountingBasis(
  companyType: string | null,
  effectiveFrom: string | null,
  day: string
): CostAccountingBasis {
  if (companyType === "supplier_partner") return "supplier-partner";
  if (companyType !== "erp") return "unsupported-commercial";
  return effectiveFrom !== null && day >= effectiveFrom ? "perpetual" : "periodic";
}

const isSaleCost = (row: ScopedMovement) => row.source === "sale" || row.source === "customer-return";

function quality(rows: ScopedMovement[]) {
  return {
    postedLines: rows.filter((row) => row.basis === "posted").length,
    storedTotalLines: rows.filter((row) => row.basis === "stored-total").length,
    historicalRateLines: rows.filter((row) => row.basis === "rate").length,
    missingCostLines: rows.filter((row) => !["posted", "stored-total", "rate"].includes(row.basis)).length,
    zeroCostLines: rows.filter((row) => !toMoney(row.quantity).isZero() && toMoney(row.value).isZero()).length,
    signMismatchLines: rows.filter((row) => toMoney(row.quantity).times(toMoney(row.value)).lt(0)).length,
  };
}

function carryingValue(rows: ScopedMovement[]) {
  const evidence = quality(rows);
  return { value: sumMoney(rows.map((row) => row.value)).toFixed(), ...evidence };
}

function valuation(rows: ScopedMovement[]) {
  const receipts = rows.filter((row) => !["outward", "bridge"].includes(classifyMovement(row)));
  const issues = rows.filter((row) => classifyMovement(row) === "outward");
  const bridge = rows.filter((row) => classifyMovement(row) === "bridge");
  const issue = carryingValue(issues);
  const received = carryingValue(receipts);
  const corrections = carryingValue(bridge);
  const declaredRows = rows.filter((row) => row.declaredValue != null);
  // Keep declared vs carrying differences signed, including both transfer legs.
  const declared = sumMoney(declaredRows.map((row) => row.declaredValue));
  const moved = sumMoney(declaredRows.map((row) => row.value));
  const net = sumMoney(rows.map((row) => row.value));
  return {
    receiptCarryingValue: received.value,
    issueCarryingValue: toMoney(issue.value).negated().toFixed(),
    signedBridgeValue: corrections.value,
    netCarryingMovement: net.toFixed(),
    declaredSignedValue: declared.toFixed(),
    comparableCarryingValue: moved.toFixed(),
    declaredLessCarryingValue: declared.minus(moved).toFixed(),
    declaredComparableLines: declaredRows.length,
    declaredBySource: bucketRows(declaredRows, (row) => row.source).map((bucket) => {
      const declaredCost = sumMoney(bucket.map((row) => row.declaredValue));
      const movedCost = sumMoney(bucket.map((row) => row.value));
      return {
        source: bucket[0].source,
        lines: bucket.length,
        declaredValue: declaredCost.toFixed(),
        carryingValue: movedCost.toFixed(),
        difference: declaredCost.minus(movedCost).toFixed(),
      };
    }),
    costEvidence: quality(rows),
  };
}

type CostQuality = ReturnType<typeof quality>;
type CostWarnings = Record<"missing" | "estimated" | "zero" | "sign", string>;
const SALE_COST_WARNINGS: CostWarnings = {
  missing: "MISSING_HISTORICAL_STOCK_COST",
  estimated: "LEGACY_HISTORICAL_COST_ESTIMATE",
  zero: "ZERO_SALE_COST_REVIEW",
  sign: "SALE_COST_SIGN_REVIEW",
};
const MOVEMENT_COST_WARNINGS: CostWarnings = {
  missing: "MISSING_MOVEMENT_COST",
  estimated: "MOVEMENT_COST_FALLBACK",
  zero: "ZERO_MOVEMENT_COST_REVIEW",
  sign: "MOVEMENT_COST_SIGN_REVIEW",
};
const BASIS_WARNINGS: Record<CostAccountingBasis, readonly string[]> = {
  periodic: ["PERIODIC_COGS_BRIDGE_REQUIRED"],
  perpetual: ["PERPETUAL_COGS_JOURNAL_RECONCILIATION_REQUIRED"],
  "supplier-partner": ["SUPPLIER_PARTNER_COST_NOT_ERP_COGS"],
  "unsupported-commercial": ["SPECIALIZED_COMMERCIAL_COST_SOURCE_REQUIRED"],
};

function costWarnings(evidence: CostQuality, warnings: CostWarnings): string[] {
  return [
    ...(evidence.missingCostLines ? [warnings.missing] : []),
    ...(evidence.storedTotalLines || evidence.historicalRateLines ? [warnings.estimated] : []),
    ...(evidence.zeroCostLines ? [warnings.zero] : []),
    ...(evidence.signMismatchLines ? [warnings.sign] : []),
  ];
}

function commercialCosting(rows: ScopedMovement[], basis: CostAccountingBasis) {
  const sales = salesEvidence(rows);
  const saleRows = rows.filter(isSaleCost);
  const q = quality(saleRows);
  const netCarryingCost = toMoney(sales.inventoryRelief).minus(sales.creditNoteInventoryRestored);
  const documentCost = sales.saleCostLessCreditNoteDocumentCost;
  const completeCarryingCost = q.missingCostLines === 0;
  const saleIssues = quality(saleRows.filter((row) => row.source === "sale"));
  const postedSaleOnly =
    saleIssues.missingCostLines === 0 && saleIssues.storedTotalLines === 0 && saleIssues.historicalRateLines === 0;
  // This is source evidence, not a posting. Periodic COGS comes from the
  // periodic accounting bridge; perpetual COGS must be reconciled to journals.
  // Supplier cash payable and unsupported companies must not appear as ERP profit.
  const ordinaryErp = basis === "periodic" || basis === "perpetual";
  return {
    basis,
    saleDocumentValue: sales.saleDocumentValue,
    creditNoteDocumentValue: sales.creditNoteDocumentValue,
    netSaleDocumentValue: sales.saleLessCreditNoteDocumentValue,
    saleDocumentCost: sales.commercialCost,
    creditNoteDocumentCost: sales.creditNoteDocumentCost,
    netCommercialDocumentCost: documentCost,
    saleInventoryRelief: sales.inventoryRelief,
    creditNoteInventoryRestored: sales.creditNoteInventoryRestored,
    netSaleStockRelief: completeCarryingCost ? netCarryingCost.toFixed() : null,
    documentCostLessStockRelief:
      completeCarryingCost && documentCost !== null ? toMoney(documentCost).minus(netCarryingCost).toFixed() : null,
    // Only exact sale relief is the expected linked COGS journal amount.
    // Credit notes have their own voucher accounting, not a sale journal.
    expectedPerpetualSaleCogsBeforeNotes: basis === "perpetual" && postedSaleOnly ? sales.inventoryRelief : null,
    bookedCogs: null,
    commercialCogsCandidate: ordinaryErp ? documentCost : null,
    costEvidence: q,
    byUom: sales.byUom.map((row) => ({
      ...row,
      // Only quantities for this UOM are used; no cross-unit division.
      // A unit cost is derived from this UOM's own source evidence.
      ...unitCostForUom(saleRows, row.uom, row.saleLessCreditNoteQuantity),
    })),
    evidenceWarnings: [...sales.evidenceWarnings, ...costWarnings(q, SALE_COST_WARNINGS), ...BASIS_WARNINGS[basis]],
  };
}

function unitCostForUom(rows: ScopedMovement[], uom: string, quantity: string) {
  const selected = rows.filter((row) => row.uom === uom);
  const sales = salesEvidence(selected);
  const q = toMoney(quantity);
  const cost = sales.saleCostLessCreditNoteDocumentCost;
  return {
    netCommercialCostPerUnit: uom && q.gt(0) && cost !== null ? toMoney(cost).div(q).toFixed() : null,
  };
}

function bucketRows(rows: ScopedMovement[], key: (row: ScopedMovement) => string) {
  const groups = new Map<string, ScopedMovement[]>();
  for (const row of rows) {
    const id = key(row);
    const bucket = groups.get(id) ?? [];
    bucket.push(row);
    groups.set(id, bucket);
  }
  return [...groups.values()];
}

function costSummary(rows: ScopedMovement[], context: CostingContext) {
  const mode = (row: ScopedMovement) => costAccountingBasis(context.companyType, context.effectiveFrom, row.day);
  const byBasis = bucketRows(rows.filter(isSaleCost), mode).map((bucket) => commercialCosting(bucket, mode(bucket[0])));
  return { ...valuation(rows), commercialByBasis: byBasis };
}

function checkMovements(rows: readonly ScopedMovement[], context: CostingContext) {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.source}:${row.lineId}`;
    if (seen.has(key)) throw new Error("STOCK_PERIOD_DUPLICATE_MOVEMENT");
    seen.add(key);
    if (row.day < context.startDate || row.day > context.endDate) throw new Error("STOCK_COSTING_DAY_OUT_OF_SCOPE");
  }
}

/** Source-linked receipt/issue valuation and COGS candidates; no GL mutations. */
export function summarizeCosting(rows: ScopedMovement[], context: CostingContext) {
  checkMovements(rows, context);
  const itemRows = bucketRows(rows, (row) =>
    JSON.stringify([row.locationId, row.stockItemId, row.stockGroupId, row.uom])
  ).map((bucket) => {
    const row = bucket[0];
    return {
      locationId: row.locationId,
      stockItemId: row.stockItemId,
      stockGroupId: row.stockGroupId,
      uom: row.uom,
      ...costSummary(bucket, context),
    };
  });
  const groupRows = bucketRows(rows, (row) => JSON.stringify([row.stockGroupId, row.uom])).map((bucket) => ({
    stockGroupId: bucket[0].stockGroupId,
    uom: bucket[0].uom,
    ...costSummary(bucket, context),
  }));
  const totals = costSummary(rows, context);
  const startBasis = costAccountingBasis(context.companyType, context.effectiveFrom, context.startDate);
  const endBasis = costAccountingBasis(context.companyType, context.effectiveFrom, context.endDate);
  return {
    periodBasis: startBasis === endBasis ? startBasis : ("mixed-periodic-perpetual" as const),
    itemRows,
    groupRows,
    totals,
    evidenceWarnings: [
      ...new Set([
        ...totals.commercialByBasis.flatMap((row) => row.evidenceWarnings),
        ...costWarnings(totals.costEvidence, MOVEMENT_COST_WARNINGS),
        ...(startBasis !== endBasis ? ["ACCOUNTING_CUTOVER_SPLIT"] : []),
        ...(startBasis === "periodic" || startBasis === "perpetual" ? [] : BASIS_WARNINGS[startBasis]),
        "COSTING_NOT_LEDGER_CERTIFIED",
      ]),
    ],
  };
}
