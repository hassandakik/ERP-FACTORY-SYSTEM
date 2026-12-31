import { sumMoney, toMoney } from "../../../lib/money";
import { classifyMovement, type ScopedMovement } from "./inwardsMath";

export function outwardCategory(row: ScopedMovement) {
  if (classifyMovement(row) !== "outward") return null;
  switch (row.source) {
    case "sale":
      return "sale";
    case "transfer-out":
      return "transfer-out";
    case "consumption":
      return "consumption";
    case "adjustment":
      return "negative-adjustment";
    case "debit-note":
      return "debit-note";
    case "supplier-return":
      return "supplier-return";
    case "offload":
      return "negative-offload";
    default:
      return "other-issue";
  }
}

function issueAmounts(rows: ScopedMovement[]) {
  // A stock issue is the negation of a signed movement, not ABS(value).
  // An anomalous issue can have negative carrying cost; preserve and flag it.
  const quantity = sumMoney(rows.map((r) => r.quantity)).negated();
  const value = sumMoney(rows.map((r) => r.value)).negated();
  return {
    quantity: quantity.toFixed(),
    value: value.toFixed(),
    rate: quantity.gt(0) ? value.div(quantity).toFixed() : null,
    lines: rows.length,
    legacyCostLines: rows.filter((r) => r.basis !== "posted").length,
    zeroCostLines: rows.filter((r) => toMoney(r.value).isZero()).length,
    negativeIssueCostLines: rows.filter((r) => toMoney(r.value).gt(0)).length,
  };
}

type DocumentField = "documentValue" | "commercialCost";
function sumDocumentField(rows: ScopedMovement[], field: DocumentField): string | null {
  // No invented zero when a sale or note lacks saved commercial evidence.
  if (rows.some((row) => row[field] == null)) return null;
  return sumMoney(rows.map((row) => row[field])).toFixed();
}

export function salesEvidence(rows: ScopedMovement[]) {
  const sales = rows.filter((row) => row.source === "sale");
  const returns = rows.filter((row) => row.source === "customer-return");
  const debitNotes = rows.filter((row) => row.source === "debit-note");
  const supplierReturns = rows.filter((row) => row.source === "supplier-return");
  const saleDocumentValue = sumDocumentField(sales, "documentValue");
  const commercialCost = sumDocumentField(sales, "commercialCost");
  const creditNoteDocumentValue = sumDocumentField(returns, "documentValue");
  const creditNoteDocumentCost = sumDocumentField(returns, "commercialCost");
  const inventoryRelief = sumMoney(sales.map((row) => row.value)).negated();
  const byUom = [...new Set([...sales, ...returns].map((row) => row.uom))].sort().map((uom) => {
    const saleQty = sumMoney(sales.filter((row) => row.uom === uom).map((row) => row.quantity)).negated();
    const returnQty = sumMoney(returns.filter((row) => row.uom === uom).map((row) => row.quantity));
    return {
      uom,
      saleQuantity: saleQty.toFixed(),
      creditNoteQuantity: returnQty.toFixed(),
      saleLessCreditNoteQuantity: saleQty.minus(returnQty).toFixed(),
    };
  });
  return {
    saleDocumentValue,
    commercialCost,
    inventoryRelief: inventoryRelief.toFixed(),
    commercialCostLessInventoryRelief:
      commercialCost === null ? null : toMoney(commercialCost).minus(inventoryRelief).toFixed(),
    creditNoteDocumentValue,
    creditNoteDocumentCost,
    saleLessCreditNoteDocumentValue:
      saleDocumentValue === null || creditNoteDocumentValue === null
        ? null
        : toMoney(saleDocumentValue).minus(creditNoteDocumentValue).toFixed(),
    saleCostLessCreditNoteDocumentCost:
      commercialCost === null || creditNoteDocumentCost === null
        ? null
        : toMoney(commercialCost).minus(creditNoteDocumentCost).toFixed(),
    creditNoteInventoryRestored: sumMoney(returns.map((row) => row.value)).toFixed(),
    debitNoteDocumentValue: sumDocumentField(debitNotes, "documentValue"),
    supplierCreditValue: sumDocumentField(supplierReturns, "documentValue"),
    byUom,
    saleLines: sales.length,
    noteLines: returns.length + debitNotes.length,
    // Debit notes and supplier credits are deliberately not netted into sale
    // revenue. Accounting basis and note purpose must be reconciled separately.
    evidenceWarnings: [
      ...(sales.some((row) => row.documentValue == null || row.commercialCost == null)
        ? ["MISSING_SALE_DOCUMENT_AMOUNT"]
        : []),
      ...(returns.some((row) => row.documentValue == null || row.commercialCost == null)
        ? ["MISSING_CREDIT_NOTE_DOCUMENT_AMOUNT"]
        : []),
      ...(commercialCost !== null && !toMoney(commercialCost).eq(inventoryRelief)
        ? ["COMMERCIAL_COST_DIFFERS_FROM_STOCK_RELIEF"]
        : []),
      ...(sales.some((row) => toMoney(row.quantity).isZero()) ? ["ZERO_QUANTITY_SALE_DOCUMENT"] : []),
      ...(debitNotes.length ? ["DEBIT_NOTE_COMMERCIAL_PURPOSE_REVIEW"] : []),
    ],
  };
}

export function summarizeOutwards(rows: ScopedMovement[]) {
  const seen = new Set<string>();
  const buckets = new Map<string, ScopedMovement[]>();
  for (const row of rows) {
    const key = `${row.source}:${row.lineId}`;
    if (seen.has(key)) throw new Error("STOCK_PERIOD_DUPLICATE_MOVEMENT");
    seen.add(key);
    const category = outwardCategory(row);
    if (!category) continue;
    const id = JSON.stringify([row.locationId, row.stockItemId, category]);
    const bucket = buckets.get(id) ?? [];
    bucket.push(row);
    buckets.set(id, bucket);
  }
  const issues = [...buckets.values()].map((records) => {
    const row = records[0];
    return {
      locationId: row.locationId,
      stockItemId: row.stockItemId,
      stockGroupId: row.stockGroupId,
      uom: row.uom,
      category: outwardCategory(row),
      ...issueAmounts(records),
    };
  });
  const outwardRows = [...buckets.values()].flat();
  const byUom = [...new Set(outwardRows.map((r) => r.uom))].sort().map((uom) => ({
    uom,
    ...issueAmounts(outwardRows.filter((row) => row.uom === uom)),
  }));
  const byCategory = [...new Set(outwardRows.map((row) => outwardCategory(row)))].sort().map((category) => ({
    category,
    value: issueAmounts(outwardRows.filter((row) => outwardCategory(row) === category)).value,
  }));
  const commercial = salesEvidence(rows);
  return {
    issues,
    byUom,
    byCategory,
    totalValue: issueAmounts(outwardRows).value,
    commercial,
    evidenceWarnings: [
      ...commercial.evidenceWarnings,
      ...(outwardRows.some((r) => r.basis !== "posted") ? ["LEGACY_ISSUE_COST_FALLBACK"] : []),
      ...(outwardRows.some((r) => toMoney(r.value).gt(0)) ? ["NEGATIVE_ISSUE_COST"] : []),
      ...(outwardRows.some((r) => toMoney(r.value).isZero()) ? ["ZERO_ISSUE_COST_REVIEW"] : []),
      ...(outwardRows.some((r) => !r.uom) ? ["UNKNOWN_ISSUE_UOM"] : []),
      ...(outwardRows.some((r) => outwardCategory(r) === "other-issue") ? ["OTHER_ISSUES_REQUIRE_SOURCE_REVIEW"] : []),
    ],
  };
}
