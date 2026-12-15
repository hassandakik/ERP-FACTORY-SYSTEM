import Decimal from "decimal.js";

export type Choice = { id: number; name: string };
export type Stock = {
  locationId: number;
  itemId: number;
  code: string;
  name: string;
  aliases: string[];
  available: string;
  value: string | null;
  storedRate?: string | null;
  blocked: boolean;
};
export type Picked = Pick<Stock, "locationId" | "itemId"> & { quantity: string };
export type Draft = {
  savedValue?: string | null;
  id: string;
  number: string;
  version: number;
  properties: number;
  destination: number;
  supplier: number;
  entire: number | null;
  date: string;
  note: string;
};
export type PostedTransfer = {
  id: string;
  number: string;
  version: number;
  date: string;
  goods: string;
  total: string;
  destination: string;
  resold: boolean;
  blocked: boolean;
};
export type Catalog = {
  posted?: PostedTransfer[];
  payees?: Choice[];
  poSuppliers?: (Choice & { company: number })[];
  canReview: boolean;
  source: number;
  currency: string;
  costs: boolean;
  canExport: boolean;
  locations: Choice[];
  suppliers: Choice[];
  properties: Choice[];
  destinations: Choice[];
  inventory: Stock[];
  drafts: (Draft & { lines: Picked[] })[];
};

const Exact = Decimal.clone({ precision: 48, rounding: Decimal.ROUND_HALF_UP });
export const itemKey = (row: Pick<Picked, "locationId" | "itemId">) => row.locationId + "/" + row.itemId;
export const quantityPattern = /^\d{1,12}(?:\.\d{1,3})?$/;

export function quote(stock: Stock, quantity: string) {
  if (stock.blocked || !quantityPattern.test(quantity)) return null;
  const qty = new Exact(quantity);
  const available = new Exact(stock.available);
  if (!qty.gt(0) || qty.gt(available)) return null;
  if (stock.value === null) return { rate: null, amount: null };
  const value = new Exact(stock.value);
  if (!value.isFinite() || !value.gt(0)) return null;
  // The retained inventory is rounded first. A final issue takes every remaining cent.
  // Match inventoryHelperReceiptOutcome.averageAnchor, including residual cents.
  const stored = new Exact(stock.storedRate ?? 0);
  const rate = stored.gt(0) && stored.times(available).toDecimalPlaces(2).eq(value) ? stored : value.div(available);
  const retained = available.minus(qty).times(rate).toDecimalPlaces(2);
  return { rate: rate.toFixed(7), amount: value.minus(retained).toFixed(2) };
}

export function sumDraft(values: string[], scale: number) {
  return values.reduce((total, value) => total.plus(value), new Exact(0)).toFixed(scale);
}
