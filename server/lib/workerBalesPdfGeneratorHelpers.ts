// Extracted from ./workerBalesPdfGenerator.ts
import { PDF } from "@shared/reportColors";

export const NAVY = PDF.brand;
export const LIGHT_NAVY = PDF.brandMid;
export const GREY = PDF.panel;
export const SLATE = PDF.ink;
export const BORDER = PDF.line;

export function fill(doc: PDFKit.PDFDocument, hex: string) {
  doc.fillColor(hex);
}
export function stroke(doc: PDFKit.PDFDocument, hex: string) {
  doc.strokeColor(hex);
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
