import { formatUsd } from "@/lib/moneyDisplay";
import { formatNumber } from "@/lib/format/numbers";
import { retailText } from "@/i18n/catalog/retail";
export const DEFAULT_RETAIL_STOCK_STATUS = "in";

export type RetailPriceStatus = "all" | "priced" | "unpriced";
export type RetailPhotoStatus = "all" | "with" | "without";
export type RetailCatalogSort = "newest" | "name" | "brand";

export interface RetailCatalogOverview {
  productCount: number;
  variantCount: number;
  stockUnits: number;
  inventoryValue: number;
  locations: Array<{ locationId: number; stockUnits: number; inventoryValue: number }>;
}

export const NO_BRAND = "Other / No Brand";
export const MAX_PRODUCT_IMAGES = 8;
export const MAX_VARIANT_IMAGES = 4;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export interface Brand {
  id: number;
  name: string;
  isNoBrand: boolean;
}

export interface Location {
  id: number;
  code: string;
  name: string;
  active?: boolean;
}

export interface RetailStock {
  locationId: number;
  locationName: string;
  quantity: number;
}

export interface RetailVariant {
  id: number;
  color: string;
  size: string;
  imageUrls: string[];
  barcode: string;
  barcodeSource?: string;
  sku: string | null;
  cost: number;
  sellingPrice: number;
  lowStockThreshold: number;
  active: boolean;
  quantity: number;
  stocks: RetailStock[];
}

export interface RetailProduct {
  id: number;
  code: string;
  name: string;
  category: string | null;
  description?: string | null;
  imageUrls: string[];
  active: boolean;
  brand: { id: number | null; name: string };
  variants: RetailVariant[];
  availableColors: string[];
  availableSizes: string[];
  totalQuantity: number;
  minSellingPrice: number;
  maxSellingPrice: number;
}

export interface RetailCatalogPage {
  items: RetailProduct[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface RetailCatalogFacets {
  colors: string[];
  sizes: string[];
  categories: string[];
  overview?: RetailCatalogOverview;
}

export interface RetailInventoryFilterFacets {
  colors: string[];
  sizes: string[];
  categories: string[];
  brandKeys: string[];
  hasUncategorized: boolean;
}

export interface RetailCatalogNavigation {
  categories: Array<{
    key: string;
    name: string;
    productCount: number;
    brands: Array<{ key: string; id: number | null; name: string; productCount: number }>;
  }>;
}

export interface DraftStock {
  locationId: number | "";
  quantity: number;
  /** Quantity loaded from the server; lets the API reject edits that would overwrite newer POS activity. */
  expectedQuantity?: number;
}

export interface DraftVariant {
  id?: number;
  color: string;
  size: string;
  imageUrls: string[];
  barcode: string;
  sku: string;
  cost: number;
  sellingPrice: number;
  lowStockThreshold: number;
  active: boolean;
  stocks: DraftStock[];
}

export interface ProductDraft {
  code: string;
  name: string;
  brandId: number | "";
  category: string;
  description: string;
  imageUrls: string[];
  active: boolean;
  variants: DraftVariant[];
}

/** Use the active company's Main location, never a hard-coded database ID. */
export function getDefaultRetailStockLocationId(locations: Location[]): DraftStock["locationId"] {
  return (
    locations.find((location) => location.active !== false && location.name.trim().toLowerCase() === "main")?.id ?? ""
  );
}

export const blankVariant = (defaultLocationId: DraftStock["locationId"] = ""): DraftVariant => ({
  color: "Default",
  size: "",
  imageUrls: [],
  barcode: "",
  sku: "",
  cost: 0,
  sellingPrice: 0,
  lowStockThreshold: 0,
  active: true,
  stocks: [{ locationId: defaultLocationId, quantity: 1 }],
});

export const blankDraft = (): ProductDraft => ({
  code: `RTL-${crypto.randomUUID()}`,
  name: "",
  brandId: "",
  category: "",
  description: "",
  imageUrls: [],
  active: true,
  variants: [blankVariant()],
});

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { credentials: "include", signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || retailText("retail.requestFailed", { status: response.status }));
  }
  return response.json();
}

export function money(value: number) {
  return formatNumber(value || 0, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** One selling price, or the lowest and highest: "$5.00 – $7.50". */
export function priceRangeText(min: number, max: number) {
  return max === min ? formatUsd(min) : `${formatUsd(min)} – ${formatUsd(max)}`;
}

export function buildInternalProductCode(name: string, brand: string) {
  const identity = `${brand}-${name}`
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `RTL-${identity || "item"}`.slice(0, 100);
}

const SIZE_RANK = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL", "5XL"];

/** Orders clothing sizes the way a shop floor does: XS, S, M, L, XL…, then numeric sizes, then the rest. */
export function compareRetailSizes(a: string, b: string): number {
  const rank = (value: string) => SIZE_RANK.indexOf(value.trim().toUpperCase());
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== -1 || rb !== -1) return (ra === -1 ? 999 : ra) - (rb === -1 ? 999 : rb);
  const na = Number.parseFloat(a);
  const nb = Number.parseFloat(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function sortRetailVariants<T extends { color: string; size: string }>(variants: T[]): T[] {
  return [...variants].sort(
    (a, b) => a.color.localeCompare(b.color, undefined, { sensitivity: "base" }) || compareRetailSizes(a.size, b.size)
  );
}
