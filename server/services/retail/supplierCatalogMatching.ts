import type { RetailSupplierCatalogStatus, Product, Variant } from "./retailSupplierCatalogPreview";

export function classifyCatalogRow(
  errors: string[],
  variant: Variant | undefined,
  product: Product | undefined,
  seenNewStyles: Set<string>,
  identity: string
) {
  let status: RetailSupplierCatalogStatus;
  if (errors.length) status = "conflict";
  else if (variant) status = "existing-variant";
  else if (product || seenNewStyles.has(identity)) status = "new-variant";
  else status = "new-product";
  if (!product && !errors.length) seenNewStyles.add(identity);
  return status;
}

export function validateVariantIdentity(
  variant: Variant | undefined,
  identifiedVariant: Variant | undefined,
  errors: string[]
) {
  if (variant && identifiedVariant && variant.id !== identifiedVariant.id) {
    errors.push("Barcode/SKU belongs to another color or size");
  }
  if (!variant && identifiedVariant) errors.push("Barcode/SKU belongs to another color or size");
}

export function matchVariant(
  skuKey: string,
  variantsBySku: Map<string, Variant>,
  barcodeKey: string,
  variantsByBarcode: Map<string, Variant>,
  errors: string[]
) {
  const skuVariant = skuKey ? variantsBySku.get(skuKey) : undefined;
  const barcodeVariant = barcodeKey ? variantsByBarcode.get(barcodeKey) : undefined;
  if (skuVariant && barcodeVariant && skuVariant.id !== barcodeVariant.id) {
    errors.push("SKU and barcode belong to two different existing variants");
  }
  const identifiedVariant = skuVariant ?? barcodeVariant;
  return identifiedVariant;
}
