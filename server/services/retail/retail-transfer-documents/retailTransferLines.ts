// Extracted from ./retailTransferDocuments.ts
import { and, eq } from "drizzle-orm";
import {
  retailStockMovements,
  retailStockOperations,
  retailProductVariants,
  retailProducts,
  locations,
  companySettings,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { toMoney } from "../../../lib/money";

type Operation = typeof retailStockOperations.$inferSelect;

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(409, message);
}

const number = (value: unknown) => Number(value ?? 0);
export const quantity = (value: number) => toMoney(value).toDecimalPlaces(6).toNumber();

export function transferLocations(op: Operation) {
  const fromLocationId = number(op.metadata.fromLocationId);
  const toLocationId = number(op.metadata.toLocationId);
  check(
    Number.isSafeInteger(fromLocationId) &&
      Number.isSafeInteger(toLocationId) &&
      fromLocationId > 0 &&
      toLocationId > 0 &&
      fromLocationId !== toLocationId,
    "Transfer location evidence is invalid"
  );
  return { fromLocationId, toLocationId };
}

async function transferDate(tx: DbTransaction, op: Operation) {
  const stored = op.metadata.voucherDate;
  if (typeof stored === "string" && /^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  const [setting] = await tx
    .select({ timezone: companySettings.timezone })
    .from(companySettings)
    .where(eq(companySettings.companyId, op.companyId));
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: setting?.timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(op.createdAt);
  } catch {
    return op.createdAt.toISOString().slice(0, 10);
  }
}

/** Current net units come from the stock movement ledger, including audited
 * corrections. Legacy single-line transfers need no fabricated voucher/backfill. */
export async function loadTransferLines(tx: DbTransaction, op: Operation) {
  const { fromLocationId, toLocationId } = transferLocations(op);
  const rows = await tx
    .select({
      id: retailStockMovements.id,
      variantId: retailStockMovements.variantId,
      locationId: retailStockMovements.locationId,
      delta: retailStockMovements.quantityDelta,
      movementType: retailStockMovements.movementType,
      name: retailProducts.name,
      code: retailProducts.code,
      barcode: retailProductVariants.barcode,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      variantImages: retailProductVariants.imageUrls,
      productImages: retailProducts.imageUrls,
    })
    .from(retailStockMovements)
    .innerJoin(
      retailProductVariants,
      and(
        eq(retailProductVariants.id, retailStockMovements.variantId),
        eq(retailProductVariants.companyId, op.companyId)
      )
    )
    .innerJoin(
      retailProducts,
      and(eq(retailProducts.id, retailProductVariants.productId), eq(retailProducts.companyId, op.companyId))
    )
    .where(
      and(
        eq(retailStockMovements.companyId, op.companyId),
        eq(retailStockMovements.referenceType, "retail_transfer"),
        eq(retailStockMovements.referenceId, String(op.id))
      )
    )
    .orderBy(retailStockMovements.id);
  const byVariant = new Map<number, { row: (typeof rows)[number]; out: number; incoming: number }>();
  for (const row of rows) {
    check(
      ["transfer_in", "transfer_out"].includes(row.movementType) &&
        [fromLocationId, toLocationId].includes(row.locationId),
      "Transfer movement evidence is inconsistent"
    );
    const item = byVariant.get(row.variantId) ?? { row, out: 0, incoming: 0 };
    if (row.locationId === fromLocationId) item.out = quantity(item.out - number(row.delta));
    else item.incoming = quantity(item.incoming + number(row.delta));
    byVariant.set(row.variantId, item);
  }
  const inTransit = op.operationType === "transfer_dispatch" && op.metadata.status === "otw";
  check(
    rows.length > 0 &&
      [...byVariant.values()].every(
        (item) => item.out >= 0 && (inTransit ? item.incoming === 0 : item.incoming === item.out)
      ),
    "Transfer movement evidence does not reconcile"
  );
  return [...byVariant.values()]
    .filter((item) => item.out > 0)
    .map(({ row, out }) => ({
      variantId: row.variantId,
      quantity: out,
      name: row.name,
      code: row.code,
      barcode: row.barcode,
      color: row.color,
      size: row.size,
      imageUrls: [...(row.variantImages ?? []), ...(row.productImages ?? [])],
    }))
    .sort((a, b) => a.variantId - b.variantId);
}

export async function document(tx: DbTransaction, op: Operation) {
  const { fromLocationId, toLocationId } = transferLocations(op);
  const items = await loadTransferLines(tx, op);
  const names = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.companyId, op.companyId));
  return {
    id: op.id,
    voucherNumber: "RETAIL-TRANSFER-" + op.id,
    voucherDate: await transferDate(tx, op),
    fromLocationId,
    toLocationId,
    fromLocationName: names.find((row) => row.id === fromLocationId)?.name ?? String(fromLocationId),
    toLocationName: names.find((row) => row.id === toLocationId)?.name ?? String(toLocationId),
    notes: typeof op.metadata.notes === "string" ? op.metadata.notes : "",
    status:
      op.metadata.status === "deleted"
        ? "deleted"
        : op.operationType === "transfer_dispatch"
          ? String(op.metadata.status ?? "unknown")
          : "received",
    revision: number(op.metadata.revision),
    canEditItems: op.operationType === "transfer" && op.metadata.status !== "deleted",
    items,
  };
}
