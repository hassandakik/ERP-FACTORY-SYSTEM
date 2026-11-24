// Extracted from ./registerChatbotPoImportRoutesPart1.ts
import { storage } from "../storage";
import type { supplierService } from "./suppliers/supplierService";
import type Decimal from "decimal.js";
import { MoneyDecimal, moneyString, parseMoneyInput } from "../lib/money";
import { emptyBody, emptyQuery, type RequestSchemas } from "../lib/validateRequest";

/** Multipart upload: the only form part is the file (req.file), so no text fields. */
export const parsePoFileInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** An amount read the way parseFloat read it, 0 when it does not parse (the old `|| 0`). */
export function amountOrZero(value: unknown): Decimal {
  return parseMoneyInput(value) ?? new MoneyDecimal(0);
}

/** Exact sum of preview line totals. */
export function sumLineTotals(lines: Array<{ lineTotal: string }>): Decimal {
  return lines.reduce((sum, line) => sum.plus(amountOrZero(line.lineTotal)), new MoneyDecimal(0));
}

type PoImportSuppliers = Awaited<ReturnType<typeof supplierService.list>>;
type PoImportStockItems = Awaited<ReturnType<typeof storage.getAllStockItems>>;

/** Supplier/stock-item matching and the AI-extraction response builder for one company. */
export function createPoImportMatchers(
  companyId: number,
  allSuppliers: PoImportSuppliers,
  allStockItems: PoImportStockItems
) {
  // ── Helper: match supplier from raw string ──────────────────────
  function tryMatchSupplier(raw: string): { id: number; name: string } | null {
    if (!raw) return null;
    const lo = raw.toLowerCase();
    const byCode = allSuppliers.find((s) => s.code?.toLowerCase() === lo);
    if (byCode) return { id: byCode.id, name: byCode.legalName };
    const byName = allSuppliers.find(
      (s) => s.legalName.toLowerCase().includes(lo) || lo.includes(s.legalName.toLowerCase())
    );
    return byName ? { id: byName.id, name: byName.legalName } : null;
  }

  // ── Helper: match stock item ────────────────────────────────────
  async function tryMatchItem(code: string, name: string): Promise<{ id: number; name: string } | null> {
    if (code) {
      const si = await storage.getStockItemByCodeOrAlias(code, companyId as number);
      if (si) return { id: si.id, name: si.name };
    }
    if (name) {
      const lo = name.toLowerCase();
      const si = allStockItems.find((s) => s.name.toLowerCase() === lo || s.code?.toLowerCase() === lo);
      if (si) return { id: si.id, name: si.name };
    }
    return null;
  }

  // ── Helper: build response from extracted data ──────────────────
  async function buildResponse(extracted: {
    poNumber: string;
    containerNumber: string;
    supplierName: string;
    supplierCode: string;
    importDate: string;
    currency: string;
    items: { name: string; code: string; quantity: number; rate: number }[];
    freight: number;
    surcharge: number;
    fumigation: number;
    documentCharges: number;
    discount: number;
    otherCharges: number;
  }) {
    const supplier = tryMatchSupplier(extracted.supplierCode) || tryMatchSupplier(extracted.supplierName);
    const lines = [];
    for (const item of extracted.items) {
      if (item.quantity <= 0) continue;
      const matched = await tryMatchItem(item.code || "", item.name || "");
      lines.push({
        rawName: item.name || item.code || "Unknown",
        rawCode: item.code || "",
        stockItemId: matched?.id ?? null,
        stockItemName: matched?.name ?? "",
        qty: item.quantity.toString(),
        rate: moneyString(item.rate || 0),
        lineTotal: moneyString(amountOrZero(item.quantity).times(amountOrZero(item.rate || 0))),
      });
    }
    const itemsTotal = sumLineTotals(lines);
    const chargesNet = amountOrZero(extracted.freight)
      .plus(amountOrZero(extracted.surcharge))
      .plus(amountOrZero(extracted.fumigation))
      .plus(amountOrZero(extracted.documentCharges))
      .minus(amountOrZero(extracted.discount))
      .plus(amountOrZero(extracted.otherCharges));
    const grandTotal = itemsTotal.plus(chargesNet);
    const unresolvedItems = lines
      .map((l, i) => (l.stockItemId ? null : { index: i, rawName: l.rawName, rawCode: l.rawCode }))
      .filter(Boolean);

    return {
      poNumber: extracted.poNumber || "",
      containerNumber: extracted.containerNumber || "",
      importDate: extracted.importDate || new Date().toISOString().split("T")[0],
      currency: extracted.currency || "USD",
      supplierId: supplier?.id ?? null,
      supplierName: supplier?.name ?? (extracted.supplierCode || extracted.supplierName || ""),
      supplierRaw: extracted.supplierCode || extracted.supplierName || "",
      lines,
      charges: {
        freight: extracted.freight,
        surcharge: extracted.surcharge,
        fumigation: extracted.fumigation,
        documentCharges: extracted.documentCharges,
        discount: extracted.discount,
        otherCharges: extracted.otherCharges,
      },
      itemsTotal: moneyString(itemsTotal),
      grandTotal: moneyString(grandTotal),
      unresolvedSupplier: !supplier,
      unresolvedItems,
      allSuppliers: allSuppliers.map((s) => ({ id: s.id, name: s.legalName, code: s.code || "" })),
      allStockItems: allStockItems.map((s) => ({ id: s.id, name: s.name, code: s.code || "" })),
    };
  }

  return { tryMatchSupplier, tryMatchItem, buildResponse };
}

// ── Flexible column lookup (Excel/CSV) ──────────────────────────
export function col(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const norm = key.toLowerCase().replace(/[\s_]+/g, "");
    const found = Object.keys(row).find((k) => k.toLowerCase().replace(/[\s_]+/g, "") === norm);
    if (found !== undefined && row[found] != null && row[found] !== "") return String(row[found]).trim();
  }
  return "";
}

/** Header-level fields read from the first sheet row. */
export function readPoHeaderFields(first: Record<string, unknown>) {
  const poNumber = col(
    first,
    "PO_Number",
    "PONumber",
    "PO Number",
    "PO#",
    "po_number",
    "PONo",
    "PO No",
    "Invoice Number",
    "InvoiceNumber"
  );
  const containerNumber = col(
    first,
    "Container_Number",
    "ContainerNumber",
    "Container Number",
    "Container",
    "CONT",
    "Container#",
    "Shipment"
  );
  const supplierCode = col(first, "Supplier_Code", "SupplierCode", "Supplier Code", "Vendor Code", "VendorCode");
  const supplierName = col(first, "Supplier_Name", "SupplierName", "Supplier", "Vendor", "Vendor Name", "From");
  const currency = col(first, "Currency", "currency") || "USD";
  const importDateRaw = col(
    first,
    "Import_Date",
    "ImportDate",
    "Import Date",
    "Date",
    "PO_Date",
    "PODate",
    "Invoice Date",
    "Invoice_Date"
  );
  const importDate = importDateRaw || new Date().toISOString().split("T")[0];
  const freight = amountOrZero(col(first, "Freight", "freight")).toNumber();
  const surcharge = amountOrZero(col(first, "Surcharge", "surcharge")).toNumber();
  const fumigation = amountOrZero(col(first, "Fumigation", "fumigation")).toNumber();
  const documentCharges = amountOrZero(
    col(first, "Document_Charges", "DocumentCharges", "Doc Charges", "DocCharges", "Document Charges")
  ).toNumber();
  const discount = amountOrZero(col(first, "Discount", "discount")).toNumber();
  const otherCharges = amountOrZero(col(first, "Other_Charges", "OtherCharges", "Other Charges")).toNumber();
  return {
    poNumber,
    containerNumber,
    supplierCode,
    supplierName,
    currency,
    importDateRaw,
    importDate,
    freight,
    surcharge,
    fumigation,
    documentCharges,
    discount,
    otherCharges,
  };
}
