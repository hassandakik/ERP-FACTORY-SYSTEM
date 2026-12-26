import type { RetailSupplierImportRow } from "./retailSupplierImportDraft";
import { retailText } from "@/i18n/catalog/retail";
export type SackItem = {
  rowNumber: number;
  name: string;
  category: string;
  brand: string;
  size: string;
  color: string;
  quantity: number;
  sellingPrice: number;
  sku: string;
  barcode: string;
  description?: string;
  imageUrls: string[];
};
export type Item = Omit<SackItem, "rowNumber">;
export type SackContentsRecord = {
  operationId: number;
  version: number;
  status: string;
  currency: string;
  totalCost: string;
  baseTotal?: string;
  exchangeRate?: string;
  contents?: SackItem[];
  contentsPreview?: { quantity: number; averageCost: string | null; baseTotal: string };
};
export type Change =
  | { kind: "append"; source: "manual" | "excel"; lines: Item[]; fileDigest?: string }
  | { kind: "edit"; rowNumber: number; line: Item }
  | { kind: "remove"; rowNumber: number };
export const empty = () => ({
  name: "",
  category: "",
  brand: "Other / No Brand",
  size: "One Size",
  color: "Default",
  quantity: "1",
  sellingPrice: "0",
  sku: "",
  barcode: "",
  description: "",
  imageUrls: [] as string[],
});
export type Form = ReturnType<typeof empty>;
export const fields = [
  ["name", () => retailText("retail.itemName2"), 240],
  ["category", () => retailText("retail.category"), 160],
  ["brand", () => retailText("retail.brand"), 120],
  ["size", () => retailText("retail.retailVariantReports.size"), 100],
  ["color", () => retailText("retail.color"), 100],
  ["sku", () => retailText("retail.sku"), 191],
  ["barcode", () => retailText("retail.barcode"), 191],
  ["description", () => retailText("retail.description"), 5000],
] as const;
export const excelLine = (row: RetailSupplierImportRow): Item => ({
  name: row.name,
  category: row.category,
  brand: row.brand,
  size: row.size,
  color: row.color,
  quantity: row.quantity,
  sellingPrice: row.sellingPrice,
  sku: row.sku,
  barcode: row.barcode,
  description: row.description,
  imageUrls: [],
});

export type ContentsProps = {
  companyId: number;
  record: SackContentsRecord;
  disabled: boolean;
  refreshing?: boolean;
  onBusyChange: (busy: boolean) => void;
};
export function validItem(form: Form) {
  return Boolean(
    form.name.trim() &&
    form.category.trim() &&
    /^\d+$/.test(form.quantity) &&
    Number(form.quantity) > 0 &&
    Number(form.quantity) <= 100000 &&
    /^\d+(?:\.\d{1,4})?$/.test(form.sellingPrice) &&
    Number(form.sellingPrice) <= 1e9
  );
}
export function manualLine(form: Form): Item {
  return {
    ...form,
    name: form.name.trim(),
    category: form.category.trim(),
    brand: form.brand.trim() || "Other / No Brand",
    size: form.size.trim() || "One Size",
    color: form.color.trim() || "Default",
    quantity: Number(form.quantity),
    sellingPrice: Number(form.sellingPrice),
  };
}
export function savedContents(record: SackContentsRecord, search: string, page: number) {
  const rows = record.contents ?? [];
  const quantity = rows.reduce((sum, r) => sum + r.quantity, 0);
  const base = Number(
    record.baseTotal ?? Number(record.totalCost) / (record.currency === "USD" ? 1 : Number(record.exchangeRate))
  );
  const average = quantity && Number.isFinite(base) ? (base / quantity).toFixed(6) : null;
  const filtered = rows.filter((r) =>
    [r.name, r.category, r.brand, r.color, r.size, r.sku, r.barcode, String(r.rowNumber)].some((v) =>
      v.toLowerCase().includes(search.trim().toLowerCase())
    )
  );
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(filtered.length / 50) - 1));
  return { rows, quantity, average, filtered, pageIndex };
}
