/**
 * Types for the BaleProducts page.
 *
 * Extracted from BaleProducts.tsx during the Phase 4 god-file split.
 */
export interface ImportPreviewRow {
  articleCode: string;
  name: string;
  category?: string;
  source?: string;
  sourceOnly?: boolean;
  description?: string;
  weightPerBaleKg?: string;
  productionPrice?: number | string;
  sellingPrice?: number | string;
  active?: boolean;
}
