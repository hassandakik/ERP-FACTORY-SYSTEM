// Pure row checks of a REF stock transfer, run by validateFactoryRefTransfer on what it loaded.
import type Decimal from "decimal.js";
import { factoryTransferRef, type FactoryTransferRow } from "@shared/factoryRefStockTransfer";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";

export type TransferCandidate = FactoryTransferRow & {
  stockItemId?: number;
  updatedAt?: string;
};

type TransferBale = {
  id: number;
  referenceNumber: string;
  articleCode: string | null;
  productName: string | null;
  productId: number | null;
  baleCode: string;
  status: string;
  deletedAt: Date | null;
  locationId: number | null;
  weightKg: string;
  quantity: number;
  updatedAt: Date;
};

/** The selected source and destination, refused unless both are active locations of the company. */
export function transferLocations<T extends { id: number }>(owned: T[], sourceId: number, destinationId: number) {
  const source = owned.find((location) => location.id === sourceId);
  const destination = owned.find((location) => location.id === destinationId);
  if (!source || !destination) throw new HttpError(400, "Select active locations within this factory company.");
  return { source, destination };
}

/** The inventory item code of a bale: its product's article code or code, else its own. */
export function baleItemCoder(products: Array<{ id: number; articleCode: string | null; code: string }>) {
  const productMap = new Map(products.map((product) => [product.id, product]));
  return (bale: Pick<TransferBale, "productId" | "articleCode" | "baleCode">) => {
    const product = bale.productId === null ? null : productMap.get(bale.productId);
    return bale.productId === null ? bale.articleCode || bale.baleCode : product?.articleCode || product?.code;
  };
}

/** The distinct item codes of the bales. */
export function baleItemCodes<B>(bales: B[], itemCode: (bale: B) => string | null | undefined): string[] {
  return [
    ...new Set(
      bales.flatMap((bale) => {
        const code = itemCode(bale);
        return code ? [code] : [];
      })
    ),
  ];
}

/** Values grouped by key, in input order. */
export function groupBy<T, K>(values: T[], keyOf: (value: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const value of values) {
    const key = keyOf(value);
    groups.set(key, [...(groups.get(key) ?? []), value]);
  }
  return groups;
}

export type TransferRowContext<B extends TransferBale> = {
  seen: Set<string>;
  byRef: Map<string, B[]>;
  reserved: Set<number>;
  byCode: Map<string, number[]>;
  itemCode: (bale: B) => string | null | undefined;
  sourceLocationId: number;
};

/** Why a matched bale cannot move from the source location, or null. */
function baleRefusal(bale: TransferBale, ctx: { reserved: Set<number>; sourceLocationId: number }): string | null {
  if (bale.deletedAt || bale.status !== "IN_STOCK") return "Unavailable: " + bale.status;
  if (bale.locationId !== ctx.sourceLocationId) return "Wrong source location";
  if (ctx.reserved.has(bale.id)) return "Bale is allocated to a customer loading";
  if (bale.quantity !== 1) return "Not an individually tracked one-unit bale";
  return null;
}

/** One requested REF: its bale and linked stock item, or why it cannot move. */
export function transferCandidate<B extends TransferBale>(raw: string, ctx: TransferRowContext<B>): TransferCandidate {
  const reference = factoryTransferRef(raw);
  if (ctx.seen.has(reference)) return { reference, error: "Duplicate REF code" };
  ctx.seen.add(reference);
  const matches = ctx.byRef.get(reference) ?? [];
  if (!matches.length)
    return { reference, error: "Factory bale REF not found (independent REF SACs are not supported)" };
  if (matches.length !== 1) return { reference, error: "Ambiguous REF code" };
  const bale = matches[0];
  const row: TransferCandidate = {
    reference: bale.referenceNumber,
    baleId: bale.id,
    articleCode: bale.articleCode,
    productName: bale.productName,
    weightKg: bale.weightKg,
    updatedAt: bale.updatedAt.toISOString(),
  };
  const refusal = baleRefusal(bale, ctx);
  if (refusal) return { ...row, error: refusal };
  const mapped = ctx.byCode.get(ctx.itemCode(bale) ?? "") ?? [];
  if (mapped.length !== 1) return { ...row, error: "Missing or ambiguous linked inventory item" };
  return { ...row, stockItemId: mapped[0] };
}

/** Bales demanded per stock item by the rows still valid. */
export function stockItemDemand(rows: TransferCandidate[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const row of rows)
    if (!row.error && row.stockItemId) {
      counts.set(row.stockItemId, (counts.get(row.stockItemId) ?? 0) + 1);
    }
  return counts;
}

/** Marks rows whose aggregate stock item demand the locked inventory cannot cover. */
export function markInventoryShortfalls(
  rows: TransferCandidate[],
  balances: Array<{ stockItemId: number; locationId: number; quantity: string | number | null }>,
  counts: Map<number, number>,
  locations: { sourceLocationId: number; destinationLocationId: number }
): void {
  const balance = new Map<string, Decimal>(
    balances.map((item) => [item.stockItemId + ":" + item.locationId, toMoney(item.quantity)])
  );
  for (const row of rows) {
    if (row.error || !row.stockItemId) continue;
    const available = balance.get(row.stockItemId + ":" + locations.sourceLocationId);
    const incoming = balance.get(row.stockItemId + ":" + locations.destinationLocationId);
    if (!available || available.lt(counts.get(row.stockItemId) ?? 0)) {
      row.error = "Insufficient linked source inventory for this product";
    } else if (incoming?.isNegative()) {
      row.error = "Destination inventory has a shortage; reconcile before transferring";
    }
  }
}
