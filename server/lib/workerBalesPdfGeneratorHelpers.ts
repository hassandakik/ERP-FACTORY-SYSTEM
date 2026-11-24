// Extracted from ./workerBalesPdfGenerator.ts

export const NAVY = "#1e3a8a";
export const LIGHT_NAVY = "#2563eb";
export const GREY = "#f1f5f9";
export const SLATE = "#334155";
export const BORDER = "#cbd5e1";

function hex2rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function fill(doc: PDFKit.PDFDocument, hex: string) {
  doc.fillColor(hex2rgb(hex) as [number, number, number]);
}
export function stroke(doc: PDFKit.PDFDocument, hex: string) {
  doc.strokeColor(hex2rgb(hex) as [number, number, number]);
}

export function isArabic(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

export interface BaleDetail {
  referenceNumber?: string | null;
  workerName?: string | null;
  productName?: string | null;
  articleCode?: string | null;
  weightKg?: string | number | null;
}

export interface GroupRow {
  workerName?: string | null;
  productName?: string | null;
  articleCode?: string | null;
  baleCount?: number;
  totalWeight?: string | number | null;
  bales?: BaleDetail[];
}

export interface WorkerSummaryRow {
  worker: string;
  count: number;
  totalKg: number;
}
