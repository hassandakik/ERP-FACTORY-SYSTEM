import { retailText } from "@/i18n/catalog/retail";
/** Shared types of the Retail supplier stock import dialog and its preview (split out of RetailSupplierImportDialog.tsx). */

export interface SupplierOption {
  id: number;
  code?: string | null;
  legalName?: string | null;
  name?: string | null;
}

export type CatalogDecision = {
  rowNumber: number;
  status: "new-product" | "new-variant" | "existing-variant" | "conflict";
  productId: number | null;
  variantId: number | null;
  existingBarcode: string | null;
  messages: string[];
};

export type BarcodePlan = {
  rowNumber: number;
  action: "reuse" | "supplier" | "generate" | "conflict";
  barcode: string | null;
  message: string;
};

export type SupplierPurchaseResult = {
  replayed: boolean;
  operationId: number;
  sackCode?: string | null;
  sackReference?: string | null;
  voucherId: number;
  purchaseTotal: string;
  baseTotal: string;
  currency: string;
  items: Array<{ rowNumber: number; variantId: number; barcode: string; quantity: number }>;
};

export type CatalogPreview = {
  decisions: CatalogDecision[];
  barcodePlans: BarcodePlan[];
  summary: { newProducts: number; newVariants: number; existingVariants: number; conflicts: number };
};

// Use the durable request identity so retries retain exactly the same reference.
export function resolveRetailSupplierInvoiceReference(
  invoiceReference: string,
  partialReceipt: boolean,
  importKey: string
): string {
  const provided = invoiceReference.trim();
  if (provided || partialReceipt) return provided;
  return `AUTO-${importKey}`;
}

// This is a draft-specific read-only preview, not live inventory. The purchase
// transaction reconciles the current catalog again before any stock is posted.
export const retailSupplierCatalogPreviewPolicy = {
  staleTime: "static",
  gcTime: 0,
  refetchInterval: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchOnMount: false,
  retry: false,
  retryOnMount: false,
} as const;

export const catalogLabels: Record<CatalogDecision["status"], string> = {
  get "new-product"() {
    return retailText("retail.newProduct");
  },
  get "new-variant"() {
    return retailText("retail.newVariant");
  },
  get "existing-variant"() {
    return retailText("retail.existingVariantRestock");
  },
  get conflict() {
    return retailText("retail.catalogConflict");
  },
};
