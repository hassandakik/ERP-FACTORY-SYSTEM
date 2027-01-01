// Extracted from ./registerChatbotPoParseRoutes.ts: builds the purchase-order
// preview returned by POST /api/chatbot/parse-po-file (catalogue matching and
// the preview payload). File reading and column mapping: ./chatbotPoSpreadsheetInput.ts.
import { businessToday } from "../../lib/dateUtils";
import type Decimal from "decimal.js";
import { storage } from "../../storage";
import { type ExtractedPurchaseOrder } from "../../chatService";
import { supplierService } from "../suppliers/supplierService";
import { MoneyDecimal, moneyString, parseMoneyInput } from "../../lib/money";
import { emptyBody, emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

/** Multipart upload: the only form part is the file (req.file), so no text fields. */
export const parsePoFileInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** An amount read the way parseFloat read it, 0 when it does not parse (the old `|| 0`). */
export function amountOrZero(value: unknown): Decimal {
  return parseMoneyInput(value) ?? new MoneyDecimal(0);
}

/** Exact sum of preview line totals. */
function sumLineTotals(lines: Array<{ lineTotal: string }>): Decimal {
  return lines.reduce((sum, line) => sum.plus(amountOrZero(line.lineTotal)), new MoneyDecimal(0));
}

export type SpreadsheetRow = Record<string, unknown>;

/** The company's suppliers and stock items that uploaded lines are matched against. */
export interface PoCatalogue {
  companyId: number;
  allSuppliers: Awaited<ReturnType<typeof supplierService.list>>;
  allStockItems: Awaited<ReturnType<typeof storage.getAllStockItems>>;
}

export async function loadPoCatalogue(companyId: number): Promise<PoCatalogue> {
  const allSuppliers = await supplierService.list(companyId, "", true);
  const allStockItems = await storage.getAllStockItems(companyId);
  return { companyId, allSuppliers, allStockItems };
}

export interface PreviewLine {
  rawName: string;
  rawCode: string;
  stockItemId: number | null;
  stockItemName: string;
  qty: string;
  rate: string;
  lineTotal: string;
}

export interface PoCharges {
  freight: number;
  surcharge: number;
  fumigation: number;
  documentCharges: number;
  discount: number;
  otherCharges: number;
}

/** Header fields of the preview, already defaulted. */
interface PoPreviewHeader {
  poNumber: string;
  containerNumber: string;
  importDate: string;
  currency: string;
  supplierCode: string;
  supplierName: string;
}

// ── Catalogue matching ─────────────────────────────────────────────────────
function tryMatchSupplier({ allSuppliers }: PoCatalogue, raw: string): { id: number; name: string } | null {
  if (!raw) return null;
  const lo = raw.toLowerCase();
  const byCode = allSuppliers.find((s) => s.code?.toLowerCase() === lo);
  if (byCode) return { id: byCode.id, name: byCode.legalName };
  const byName = allSuppliers.find(
    (s) => s.legalName.toLowerCase().includes(lo) || lo.includes(s.legalName.toLowerCase())
  );
  return byName ? { id: byName.id, name: byName.legalName } : null;
}

export async function tryMatchItem(
  { companyId, allStockItems }: PoCatalogue,
  code: string,
  name: string
): Promise<{ id: number; name: string } | null> {
  if (code) {
    const si = await storage.getStockItemByCodeOrAlias(code, companyId);
    if (si) return { id: si.id, name: si.name };
  }
  if (name) {
    const lo = name.toLowerCase();
    const si = allStockItems.find((s) => s.name.toLowerCase() === lo || s.code?.toLowerCase() === lo);
    if (si) return { id: si.id, name: si.name };
  }
  return null;
}

// ── Preview payload ────────────────────────────────────────────────────────
function poChargesNet(charges: PoCharges): Decimal {
  return amountOrZero(charges.freight)
    .plus(amountOrZero(charges.surcharge))
    .plus(amountOrZero(charges.fumigation))
    .plus(amountOrZero(charges.documentCharges))
    .minus(amountOrZero(charges.discount))
    .plus(amountOrZero(charges.otherCharges));
}

export function poPreviewPayload(
  catalogue: PoCatalogue,
  header: PoPreviewHeader,
  lines: PreviewLine[],
  charges: PoCharges
) {
  const { supplierCode, supplierName } = header;
  const supplier = tryMatchSupplier(catalogue, supplierCode) || tryMatchSupplier(catalogue, supplierName);
  const itemsTotal = sumLineTotals(lines);
  const unresolvedItems = lines
    .map((l, i) => (l.stockItemId ? null : { index: i, rawName: l.rawName, rawCode: l.rawCode }))
    .filter(Boolean);
  return {
    poNumber: header.poNumber,
    containerNumber: header.containerNumber,
    importDate: header.importDate,
    currency: header.currency,
    supplierId: supplier?.id ?? null,
    supplierName: supplier?.name ?? (supplierCode || supplierName || ""),
    supplierRaw: supplierCode || supplierName || "",
    lines,
    charges,
    itemsTotal: moneyString(itemsTotal),
    grandTotal: moneyString(itemsTotal.plus(poChargesNet(charges))),
    unresolvedSupplier: !supplier,
    unresolvedItems,
    allSuppliers: catalogue.allSuppliers.map((s) => ({ id: s.id, name: s.legalName, code: s.code || "" })),
    allStockItems: catalogue.allStockItems.map((s) => ({ id: s.id, name: s.name, code: s.code || "" })),
  };
}

// Preview lines for AI-extracted items, matched one by one; non-positive
// quantities are skipped.
async function extractedPreviewLines(
  catalogue: PoCatalogue,
  items: ExtractedPurchaseOrder["items"]
): Promise<PreviewLine[]> {
  const lines = [];
  for (const item of items) {
    if (item.quantity <= 0) continue;
    const matched = await tryMatchItem(catalogue, item.code || "", item.name || "");
    lines.push(extractedPreviewLine(item, matched));
  }
  return lines;
}

function extractedPreviewLine(
  item: ExtractedPurchaseOrder["items"][number],
  matched: { id: number; name: string } | null
): PreviewLine {
  return {
    rawName: item.name || item.code || "Unknown",
    rawCode: item.code || "",
    stockItemId: matched?.id ?? null,
    stockItemName: matched?.name ?? "",
    qty: item.quantity.toString(),
    rate: moneyString(item.rate || 0),
    lineTotal: moneyString(amountOrZero(item.quantity).times(amountOrZero(item.rate || 0))),
  };
}

export async function previewFromExtraction(catalogue: PoCatalogue, extracted: ExtractedPurchaseOrder) {
  const lines = await extractedPreviewLines(catalogue, extracted.items);
  return poPreviewPayload(
    catalogue,
    {
      poNumber: extracted.poNumber || "",
      containerNumber: extracted.containerNumber || "",
      importDate: extracted.importDate || businessToday(),
      currency: extracted.currency || "USD",
      supplierCode: extracted.supplierCode,
      supplierName: extracted.supplierName,
    },
    lines,
    {
      freight: extracted.freight,
      surcharge: extracted.surcharge,
      fumigation: extracted.fumigation,
      documentCharges: extracted.documentCharges,
      discount: extracted.discount,
      otherCharges: extracted.otherCharges,
    }
  );
}
