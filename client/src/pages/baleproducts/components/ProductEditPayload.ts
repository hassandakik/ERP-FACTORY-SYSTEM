// Extracted from ./BaleProductsDialog1.tsx
/** The changed product fields only; unchanged fields are never resent. */
export interface ProductEditPayload {
  name?: string;
  articleCode?: string;
  weightPerBaleKg?: number | null;
  categoryId?: number | null;
  source?: string | null;
  description?: string;
  productionPrice?: string;
  sellingPrice?: string;
  labelDesignColor?: string | null;
  grade?: string;
}
