import { defined } from "@shared/defined";
import Decimal from "decimal.js";
import type ExcelJS from "exceljs";
import { getSupplierReturnPostedExportCopy } from "@/i18n/supplierReturnPostedExportTranslations";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

export type ReturnMatchCandidate = {
  offloadItemId: number;
  offloadId: number;
  containerNumber: string;
  supplierName: string | null;
  code: string;
  name: string;
  originalQty: string;
  returnedQty: string;
  remainingQty: string;
  availableQty: string;
  unitPurchaseCost: string;
  unitLandedCost: string;
  averageCost?: string;
};
export type ReturnMatchEntry = {
  row: number;
  code: string;
  quantity: string;
  requestedQuantity?: string;
  status: string;
  candidate?: ReturnMatchCandidate;
  valid: boolean;
};
export type ReturnMatchReportInput = {
  supplierName?: string | null;
  fileName?: string;
  entries: ReturnMatchEntry[];
  language?: ApplicationLanguage;
};
const excelText = (value: unknown): string => {
  const text = String(value ?? "");
  // Excel formula-safe strings: codes, names and imported references are user-owned.
  return /^[\s\p{Cc}]*[=+\-@]/u.test(text) ? "'" + text : text;
};
function totalsByContainer(matched: ReturnMatchReportInput["entries"]) {
  const totals = new Map<string, { article: string; name: string; container: string; qty: Decimal; credit: Decimal }>();
  for (const line of matched) {
    const item = defined(line.candidate, "matched line candidate");
    const key = JSON.stringify([item.code, item.name, item.containerNumber, item.offloadId]);
    const total = totals.get(key) || {
      article: excelText(item.code),
      name: excelText(item.name),
      container: excelText(item.containerNumber),
      qty: new Decimal(0),
      credit: new Decimal(0),
    };
    total.qty = total.qty.add(line.quantity);
    total.credit = total.credit.add(new Decimal(line.quantity).mul(item.unitPurchaseCost));
    totals.set(key, total);
  }
  return [...totals.values()].sort(
    (a, b) => a.article.localeCompare(b.article) || a.container.localeCompare(b.container)
  );
}

export function buildErpSupplierReturnMatchWorkbook(wb: ExcelJS.Workbook, data: ReturnMatchReportInput) {
  const copy = getSupplierReturnPostedExportCopy(data.language ?? "en");
  const columns = [
    { header: factorySuppliersText("factory-suppliers.refNumber"), key: "ref", width: 22 },
    { header: factorySuppliersText("factory-suppliers.articleNumber"), key: "article", width: 24 },
    { header: factorySuppliersText("factory-suppliers.baleName"), key: "name", width: 38 },
    { header: factorySuppliersText("factory-suppliers.qty"), key: "qty", width: 14 },
    { header: factorySuppliersText("factory-suppliers.container"), key: "container", width: 27 },
    { header: factorySuppliersText("factory-suppliers.supplier"), key: "supplier", width: 35 },
    { header: factorySuppliersText("factory-suppliers.offloadId"), key: "offload", width: 15 },
    { header: factorySuppliersText("factory-suppliers.originalQty"), key: "original", width: 18 },
    { header: factorySuppliersText("factory-suppliers.alreadyReturned"), key: "returned", width: 21 },
    { header: factorySuppliersText("factory-suppliers.remaining"), key: "remaining", width: 18 },
    { header: factorySuppliersText("factory-suppliers.stockAvailable"), key: "stock", width: 19 },
    { header: factorySuppliersText("factory-suppliers.purchaseUnitUsd"), key: "purchase", width: 24 },
    { header: factorySuppliersText("factory-suppliers.landedUnitUsd"), key: "landed", width: 22 },
    { header: factorySuppliersText("factory-suppliers.estimatedSupplierCreditUsd"), key: "credit", width: 30 },
    { header: factorySuppliersText("factory-suppliers.matchStatus"), key: "status", width: 26 },
    { header: factorySuppliersText("factory-suppliers.inputRow"), key: "inputRow", width: 16 },
    { header: copy.requestedRowQty, key: "requested", width: 22 },
    { header: copy.allocatedQty, key: "allocated", width: 18 },
    { header: copy.unallocatedRowQty, key: "unallocated", width: 23 },
    { header: copy.averageUnit, key: "average", width: 27 },
    { header: copy.estimatedInventory, key: "inventoryEstimate", width: 34 },
    { header: copy.estimatedVariance, key: "varianceEstimate", width: 27 },
    { header: copy.offloadItem, key: "offloadItem", width: 18 },
  ];
  const addSheet = createAddSheet({ wb, columns });

  const requests = wb.addWorksheet(copy.inputAllocations);
  requests.columns = [
    { header: copy.excelRow, key: "row", width: 16 },
    { header: copy.requestedArticle, key: "code", width: 26 },
    { header: copy.requested, key: "requested", width: 19 },
    { header: copy.allocatedQty, key: "allocated", width: 19 },
    { header: copy.unallocated, key: "unallocated", width: 22 },
    { header: copy.status, key: "status", width: 24 },
  ];
  requests.getRow(1).font = { bold: true };
  requests.views = [{ state: "frozen", ySplit: 1 }];
  const inputRows = groupRequests(data.entries);
  for (const [row, item] of [...inputRows].sort(([a], [b]) => a - b)) {
    const remaining = Decimal.max(item.requested.minus(item.allocated), 0);
    requests.addRow({
      row,
      code: item.code,
      requested: item.requested.toNumber(),
      allocated: item.allocated.toNumber(),
      unallocated: remaining.toNumber(),
      status: item.status === "matched" && remaining.eq(0) && item.allocated.eq(item.requested) ? "matched" : "review",
    });
  }

  const matched = data.entries.filter((row) => row.valid);
  const review = data.entries.filter((row) => !row.valid);
  addSheet("Matched Containers", matched);
  addSheet("Unmatched - Review", review);

  const summary = wb.addWorksheet("Quantity Summary");
  summary.getColumn(1).width = 28;
  summary.getColumn(2).width = 40;
  summary.getColumn(3).width = 26;
  summary.getColumn(4).width = 16;
  summary.getColumn(5).width = 28;
  summary.addRow([
    factorySuppliersText("factory-suppliers.supplierFilter"),
    excelText(data.supplierName || factorySuppliersText("factory-suppliers.allSuppliers")),
  ]);
  summary.addRow([
    factorySuppliersText("factory-suppliers.inputFile"),
    excelText(data.fileName || factorySuppliersText("factory-suppliers.manualArticleEntry")),
  ]);
  summary.addRow([
    factorySuppliersText("factory-suppliers.matchedInputRows"),
    new Set(matched.map((row) => row.row)).size,
  ]);
  summary.addRow([
    factorySuppliersText("factory-suppliers.unmatchedBlockedInputRows"),
    new Set(review.map((row) => row.row)).size,
  ]);
  summary.addRow([
    factorySuppliersText("factory-suppliers.important"),
    factorySuppliersText("factory-suppliers.previewOnlyNoInventory"),
  ]);
  summary.addRow([
    factorySuppliersText("factory-suppliers.note"),
    factorySuppliersText("factory-suppliers.creditIsAnEstimate"),
  ]);
  summary.addRow([]);
  summary.addRow([
    factorySuppliersText("factory-suppliers.articleNumber"),
    factorySuppliersText("factory-suppliers.baleName"),
    factorySuppliersText("factory-suppliers.container"),
    factorySuppliersText("factory-suppliers.qty"),
    factorySuppliersText("factory-suppliers.estSupplierCreditUsd"),
  ]);
  summary.getRow(8).font = { bold: true };
  summary.views = [{ state: "frozen", ySplit: 8 }];
  const ordered = totalsByContainer(matched);
  for (const row of ordered)
    summary.addRow([
      row.article,
      row.name,
      row.container,
      row.qty.toNumber(),
      row.credit.toDecimalPlaces(2).toNumber(),
    ]);
  const sumQty = ordered.reduce((amount, row) => amount.add(row.qty), new Decimal(0));
  const sumCredit = ordered.reduce((amount, row) => amount.add(row.credit), new Decimal(0));
  summary.addRow(["TOTAL", "", "", sumQty.toNumber(), sumCredit.toDecimalPlaces(2).toNumber()]).font = { bold: true };
}

function getEstInventory(item: ReturnMatchCandidate | undefined, line: ReturnMatchEntry, qty: Decimal) {
  return item?.averageCost != null && line.valid ? qty.mul(item.averageCost).toDecimalPlaces(2) : null;
}

function getEstCredit(item: ReturnMatchCandidate | undefined, line: ReturnMatchEntry, qty: Decimal) {
  return item && line.valid ? qty.mul(item.unitPurchaseCost).toDecimalPlaces(2) : null;
}

function groupRequests(entries: ReturnMatchEntry[]) {
  const inputRows = new Map<number, { code: string; requested: Decimal; allocated: Decimal; status: string }>();
  for (const entry of entries) {
    const existing = inputRows.get(entry.row);
    const requested = new Decimal(entry.requestedQuantity ?? entry.quantity);
    const allocated = entry.valid ? new Decimal(entry.quantity) : new Decimal(0);
    if (existing) {
      existing.allocated = existing.allocated.plus(allocated);
      if (!entry.valid) existing.status = "review";
    } else {
      inputRows.set(entry.row, {
        code: excelText(entry.code),
        requested,
        allocated,
        status: entry.valid ? "matched" : "review",
      });
    }
  }
  return inputRows;
}
function candidateQuantities(item: ReturnMatchCandidate | undefined) {
  return {
    original: item ? Number(item.originalQty) : "",
    returned: item ? Number(item.returnedQty) : "",
    remaining: item ? Number(item.remainingQty) : "",
    stock: item ? Number(item.availableQty) : "",
    purchase: item ? Number(item.unitPurchaseCost) : "",
    landed: item ? Number(item.unitLandedCost) : "",
  };
}
function matchRow(line: ReturnMatchEntry) {
  const item = line.candidate;
  const qty = line.valid ? new Decimal(line.quantity) : new Decimal(0);
  const requestedQty = new Decimal(line.requestedQuantity ?? line.quantity);
  const estInventory = getEstInventory(item, line, qty);
  const estCredit = getEstCredit(item, line, qty);
  return {
    // ERP tracks bulk article quantities rather than unique physical bale references.
    // Use the real offload record identifier as the reference, never invent a bale number.
    ref: item ? "OFFLOAD-" + item.offloadId : "",
    article: excelText(item?.code || line.code),
    name: excelText(item?.name),
    qty: qty.toNumber(),
    container: excelText(item?.containerNumber),
    supplier: excelText(item?.supplierName),
    offload: item?.offloadId || "",
    ...candidateQuantities(item),
    credit: estCredit?.toNumber() ?? 0,
    status: line.valid ? "matched" : line.status,
    inputRow: line.row,
    requested: requestedQty.toNumber(),
    allocated: qty.toNumber(),
    unallocated: "", // See row summary: a request may span several containers.
    average: item?.averageCost == null ? "" : Number(item.averageCost),
    inventoryEstimate: estInventory?.toNumber() ?? "",
    varianceEstimate: estInventory && estCredit ? estInventory.minus(estCredit).toNumber() : "",
    offloadItem: item?.offloadItemId ?? "",
  };
}

function createAddSheet({
  wb,
  columns,
}: {
  wb: ExcelJS.Workbook;
  columns: { header: string; key: string; width: number }[];
}) {
  return (name: string, rows: ReturnMatchEntry[]) => {
    const sheet = wb.addWorksheet(name);
    sheet.columns = columns;
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: "A1", to: "W1" };
    for (const line of rows) {
      sheet.addRow(matchRow(line));
    }
  };
}
