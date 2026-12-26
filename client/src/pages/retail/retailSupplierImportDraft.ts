import { retailText } from "@/i18n/catalog/retail";
/** Phase 1: client-side preflight only. NEVER post these rows to /api/retail/import:
 * the legacy endpoint sets absolute stock and does not create supplier payable. */
export interface RetailSupplierImportRow {
  rowNumber: number;
  name: string;
  brand: string;
  category: string;
  color: string;
  size: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  mainImage: string;
  extraImages: string[];
  sku: string;
  barcode: string;
  description: string;
  errors: string[];
  warnings: string[];
}

export const RETAIL_SUPPLIER_IMPORT_LIMIT = 5000;
export const RETAIL_SUPPLIER_TEMPLATE_COLUMNS = [
  "Category",
  "Brand",
  "Size",
  "Color",
  "Quantity",
  "Cost Price",
  "Selling Price",
] as const;

type SourceRow = { rowNumber: number; values: Record<string, unknown> };
const normalizeHeader = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[ _-]+/g, "");
const normalizeIdentity = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

function field(values: Record<string, unknown>, ...aliases: string[]): unknown {
  const keys = new Map(Object.entries(values).map(([key, value]) => [normalizeHeader(key), value]));
  for (const alias of aliases) {
    const value = keys.get(normalizeHeader(alias));
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return "";
}

function asText(input: unknown): string {
  if (typeof input === "string") return input.trim();
  if (typeof input === "number" && Number.isFinite(input)) return String(input);
  if (input == null) return "";
  return String(input).trim();
}

function validPrice(input: unknown): number | null {
  if (input === "" || input == null) return null;
  const raw = asText(input);
  // Reject formatted prices instead of guessing whether commas mean thousands or decimals.
  if (!/^(?:\d+)(?:\.\d{1,4})?$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value <= 1_000_000_000 ? value : null;
}

export function parseRetailSupplierImportRows(sources: SourceRow[]): RetailSupplierImportRow[] {
  const seenVariants = new Map<string, number>();
  const seenBarcodes = new Map<string, number>();
  const seenSkus = new Map<string, number>();

  return sources.map(({ rowNumber, values }) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suppliedName = asText(field(values, "Item Name", "Name"));
    const category = asText(field(values, "Category"));
    const { brand, size, color, name } = parseProductDetails(values, suppliedName, category);
    const qtyInput = asText(field(values, "Quantity", "Qty"));
    const costInput = field(values, "Cost Price", "Cost");
    const sellingInput = field(values, "Selling Price", "Price");
    const mainImage = asText(field(values, "Main Image", "Image", "ImageUrl", "VariantImageUrl"));
    const extraImageInput = asText(field(values, "Extra Images"));
    const extraImages = extraImageInput
      .split(/[;,|]/)
      .map((value) => value.trim())
      .filter(Boolean);
    const rawSku = field(values, "SKU", "Code");
    const rawBarcode = field(values, "Barcode");
    const sku = asText(rawSku);
    const barcode = asText(rawBarcode);
    const description = asText(field(values, "Description"));
    const quantity = Number(qtyInput);
    const costPrice = validPrice(costInput);
    const sellingPrice = validPrice(sellingInput);

    validateRequiredFields(category, errors, rawSku, rawBarcode, quantity);
    if (costPrice === null) errors.push(retailText("retail.costPriceMustBe"));
    if (sellingPrice === null) errors.push(retailText("retail.sellingPriceMustBe"));
    validateBarcode(barcode, errors, sku, name, brand);
    if (category.length > 160) errors.push(retailText("retail.categoryMustBe160"));
    if (size.length > 100 || color.length > 100) errors.push(retailText("retail.sizeAndColorMust"));
    if (description.length > 5000) errors.push(retailText("retail.descriptionMustBe5000"));

    const variantKey = [
      sku ? normalizeIdentity(sku) : normalizeIdentity(brand) + "/" + normalizeIdentity(name),
      normalizeIdentity(color),
      normalizeIdentity(size),
    ].join("|");

    checkDuplicateVariant();
    if (barcode) {
      const prior = seenBarcodes.get(normalizeIdentity(barcode));
      if (prior !== undefined) errors.push(retailText("retail.duplicateBarcodeAlsoExcel", { prior }));
      else seenBarcodes.set(normalizeIdentity(barcode), rowNumber);
    }

    checkDuplicateSku();
    if (!barcode) warnings.push(retailText("retail.aBarcodeWillBe"));
    if (mainImage || extraImages.length) warnings.push(retailText("retail.imageColumnsAreIgnored"));

    return buildImportRow();

    function buildImportRow() {
      return {
        rowNumber,
        name,
        category,
        brand,
        size,
        color,
        quantity: Number.isFinite(quantity) ? quantity : 0,
        costPrice: costPrice ?? 0,
        sellingPrice: sellingPrice ?? 0,
        mainImage,
        extraImages,
        sku,
        barcode,
        description,
        errors,
        warnings,
      };
    }

    function checkDuplicateSku() {
      if (sku) {
        // SKU identifies a sellable variant; do not allow a single SKU for different variants.
        const prior = seenSkus.get(normalizeIdentity(sku));
        if (prior !== undefined) errors.push(retailText("retail.duplicateSkuAlsoExcel", { prior }));
        else seenSkus.set(normalizeIdentity(sku), rowNumber);
      }
    }

    function checkDuplicateVariant() {
      if (name) {
        const prior = seenVariants.get(variantKey);
        if (prior !== undefined) errors.push(retailText("retail.duplicateProductSizeColor", { prior }));
        else seenVariants.set(variantKey, rowNumber);
      }
    }
  });
}

export function summarizeRetailSupplierImport(rows: RetailSupplierImportRow[]) {
  const valid = rows.filter((row) => row.errors.length === 0);
  return {
    totalRows: rows.length,
    validRows: valid.length,
    invalidRows: rows.length - valid.length,
    totalUnits: valid.reduce((total, row) => total + row.quantity, 0),
    totalCost: valid.reduce((total, row) => total + Math.round(row.costPrice * row.quantity * 10000) / 10000, 0),
    // Not a booking, payable, inventory valuation or posted ledger entry.
  };
}

function validateBarcode(barcode: string, errors: string[], sku: string, name: string, brand: string) {
  if (barcode && !/^[a-zA-Z0-9-]{4,191}$/.test(barcode)) {
    errors.push(retailText("retail.barcodeMustBe4"));
  }
  if (sku.length > 191) errors.push(retailText("retail.skuMustBe191"));
  if (name.length > 240) errors.push(retailText("retail.itemNameMustBe"));
  if (brand.length > 120) errors.push(retailText("retail.brandMustBe120"));
}

function validateRequiredFields(
  category: string,
  errors: string[],
  rawSku: unknown,
  rawBarcode: unknown,
  quantity: number
) {
  if (!category) errors.push(retailText("retail.categoryIsRequired"));
  // Excel numeric cells silently remove leading zeroes and can round long
  // identifiers. Require explicit text for all scanner identities.
  if (typeof rawSku === "number") errors.push(retailText("retail.skuWasStoredAs"));
  if (typeof rawBarcode === "number") errors.push(retailText("retail.barcodeWasStoredAs"));
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000) {
    errors.push(retailText("retail.quantityMustBeAn"));
  }
}

function parseProductDetails(values: Record<string, unknown>, suppliedName: string, category: string) {
  const brand = asText(field(values, "Brand")) || "Other / No Brand";
  const size = asText(field(values, "Size")) || "One Size";
  const color = asText(field(values, "Color")) || "Default";
  // Deterministic names follow the existing retail naming convention. Retain
  // explicit legacy names so existing named styles and barcodes still match.
  const name =
    suppliedName ||
    (category
      ? [brand === "Other / No Brand" ? "" : brand, category, color, size]
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim()
      : "");
  return { brand, size, color, name };
}
