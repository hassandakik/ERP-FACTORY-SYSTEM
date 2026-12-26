import { allocateSackInvoiceCents, MAX_INVOICE_SACKS } from "@shared/retailSackInvoiceAllocation";
import { retailText } from "@/i18n/catalog/retail";

export type SackInvoiceLine = {
  articleCode: string;
  name: string;
  quantity: number;
  unitCost: number;
  total: number;
};

export type SackCommercialInvoice = {
  reference: string;
  date: string;
  lines: SackInvoiceLine[];
  quantity: number;
  subtotal: number;
  charges: number;
  total: number;
};

const cellText = (value: unknown): string => {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value) return cellText(value.result);
    if ("text" in value) return cellText(value.text);
    if ("richText" in value && Array.isArray(value.richText))
      return value.richText.map((part: { text?: string }) => part.text ?? "").join("");
    return "";
  }
  return String(value).trim();
};
const normalized = (value: unknown) =>
  cellText(value)
    .toLowerCase()
    .replace(/[\s_.-]+/g, "");
function cents(value: unknown, label: string) {
  const text = cellText(value);
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) throw new Error(retailText("retail.invalidLabel", { label }));
  const amount = Math.round(Number(text) * 100);
  if (!Number.isSafeInteger(amount) || Math.abs(amount) > 1e12)
    throw new Error(retailText("retail.invalidLabel", { label }));
  return amount;
}

/** The commercial invoice is a cost source, not a list of individual retail pieces. */
export function parseSackCommercialInvoice(rows: unknown[][]): SackCommercialInvoice {
  const header = rows.findIndex((row) => {
    const keys = row.map(normalized);
    return ["articlecode", "product", "qty", "price/bale", "total"].every((key) => keys.includes(key));
  });
  if (header < 0) throw new Error(retailText("retail.commercialInvoiceColumnsNot"));
  const keys = rows[header].map(normalized);
  const col = (key: string) => keys.indexOf(key);
  const meta = (key: string) => {
    const row = rows.slice(0, header).find((r) => r.some((cell) => normalized(cell) === key));
    if (!row) return "";
    const index = row.findIndex((cell) => normalized(cell) === key);
    return (
      row
        .slice(index + 1)
        .map(cellText)
        .filter((value) => value && normalized(value) !== key)
        .at(-1) ?? ""
    );
  };
  const reference = meta("invoiceno");
  const date = meta("date");
  const status = meta("status");
  if (!reference || reference.length > 100 || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error(retailText("retail.invoiceNumberAndIso"));
  if (status && status.toLowerCase() !== "finalized") throw new Error(retailText("retail.onlyFinalizedInvoicesCan"));
  const lines: SackInvoiceLine[] = [];
  let quantity = 0;
  let goodsCents = 0;
  let totalsIndex = -1;
  for (let i = header + 1; i < rows.length; i++) {
    const row = rows[i];
    const name = cellText(row[col("product")]);
    const label = normalized(name);
    if (label === "totals" || label === "total") {
      if (Number(cellText(row[col("qty")])) !== quantity || cents(row[col("total")], "goods total") !== goodsCents)
        throw new Error(retailText("retail.invoiceItemTotalsDo"));
      totalsIndex = i;
      break;
    }
    if (label.startsWith("subtotal")) continue;
    if (row.every((value) => !cellText(value))) continue;
    const articleCode = cellText(row[col("articlecode")]);
    const qty = Number(cellText(row[col("qty")]));
    const unit = cents(row[col("price/bale")], retailText("retail.pricePerBaleOnRow", { number: i + 1 }));
    const total = cents(row[col("total")], retailText("retail.totalOnRowNumber", { number: i + 1 }));
    if (hasInvalidBaleAmounts(articleCode, name, qty, unit, total))
      throw new Error(retailText("retail.invalidBaleLineOnRow", { number: i + 1 }));
    quantity += qty;
    goodsCents += total;
    if (quantity > 50000 || lines.length >= 5000 || goodsCents > 1e12)
      throw new Error(retailText("retail.commercialInvoiceExceedsImport"));
    lines.push({ articleCode, name, quantity: qty, unitCost: unit / 100, total: total / 100 });
  }
  if (!lines.length || totalsIndex < 0) throw new Error(retailText("retail.invoiceBaleLinesOr"));
  const { chargeCents, grandTotal } = reconcileInvoiceCharges(rows, totalsIndex, col, goodsCents);
  return {
    reference,
    date,
    lines,
    quantity,
    subtotal: goodsCents / 100,
    charges: chargeCents / 100,
    total: grandTotal / 100,
  };
}
function reconcileInvoiceCharges(
  rows: unknown[][],
  totalsIndex: number,
  col: (key: string) => number,
  goodsCents: number
) {
  let chargeCents = 0;
  let subtotalSeen = false;
  let grandTotal: number | null = null;
  for (const row of rows.slice(totalsIndex + 1)) {
    const label = normalized(row[col("price/bale")]);
    if (label === "subtotal") {
      checkSubtotal(row[col("total")], subtotalSeen, goodsCents);
      subtotalSeen = true;
    } else if (label === "grandtotal") {
      grandTotal = cents(row[col("total")], "grand total");
      break;
    } else if (subtotalSeen && label) {
      chargeCents += cents(row[col("total")], "invoice charge");
    }
  }
  if (!subtotalSeen || grandTotal === null || grandTotal !== goodsCents + chargeCents || !inTotalRange(grandTotal))
    throw new Error(retailText("retail.invoiceGrandTotalDoes"));
  return { chargeCents, grandTotal };
}
function checkSubtotal(value: unknown, subtotalSeen: boolean, goodsCents: number) {
  if (subtotalSeen || cents(value, "subtotal") !== goodsCents)
    throw new Error(retailText("retail.invoiceSubtotalDoesNot"));
}
function inTotalRange(value: number) {
  return value >= 0 && value <= 1e12;
}
export type InvoicePhysicalSack = {
  sackReference: string;
  name: string;
  articleCode: string;
  goodsCostCents: number;
  allocatedCents: number;
};
export type SackInvoiceBatch = { invoice: SackCommercialInvoice; sacks: InvoicePhysicalSack[] };

function hasInvalidBaleAmounts(articleCode: string, name: string, qty: number, unit: number, total: number) {
  return !articleCode || !name || !Number.isSafeInteger(qty) || qty < 1 || unit < 0 || total !== qty * unit;
}

export function buildSackInvoiceBatch(invoice: SackCommercialInvoice): SackInvoiceBatch {
  if (invoice.quantity > MAX_INVOICE_SACKS)
    throw Error(retailText("retail.maximumMaxInvoiceSacksPhysical", { MAX_INVOICE_SACKS }));
  const sacks = invoice.lines.flatMap((line) =>
    Array.from({ length: line.quantity }, () => ({
      name: line.name,
      articleCode: line.articleCode,
      goodsCostCents: Math.round(line.unitCost * 100),
    }))
  );
  const costs = allocateSackInvoiceCents(
    sacks.map((sack) => sack.goodsCostCents),
    Math.round(invoice.charges * 100)
  );
  if (
    sacks.length !== invoice.quantity ||
    costs.reduce((sum, value) => sum + value, 0) !== Math.round(invoice.total * 100)
  )
    throw Error(retailText("retail.sackInvoiceTotalsDo"));
  return {
    invoice,
    sacks: sacks.map((sack, index) => ({
      ...sack,
      sackReference: invoice.reference.slice(0, 96) + "-" + String(index + 1).padStart(3, "0"),
      allocatedCents: costs[index],
    })),
  };
}

export function validSackInvoiceBatch(batch: SackInvoiceBatch) {
  const refs = batch.sacks.map((sack) => sack.sackReference.trim().toLowerCase());
  return (
    batch.sacks.length > 0 &&
    new Set(refs).size === refs.length &&
    batch.sacks.every(
      (sack) =>
        Boolean(sack.sackReference.trim()) &&
        sack.sackReference.trim().length <= 100 &&
        !/^SACK-ID-/i.test(sack.sackReference.trim()) &&
        Boolean(sack.name.trim()) &&
        sack.name.trim().length <= 240 &&
        Boolean(sack.articleCode.trim()) &&
        sack.articleCode.trim().length <= 191
    )
  );
}
