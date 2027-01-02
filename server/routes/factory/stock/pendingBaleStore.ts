import { and, eq, inArray, isNull } from "drizzle-orm";
import { factoryPendingBales, factoryBaleProducts, type FactoryPendingBale } from "@shared/schema";
import { pendingBaleReference, PENDING_BALE_LIMIT } from "@shared/pendingBaleReferences";
import type { DbTransaction } from "../../../db";
import { resolveStockEntryProductionAttributions } from "../../../services/factory/stockEntryProductionAttribution";
import { parseMoneyInput } from "../../../lib/money";
import type { parseStockEntryRequest } from "./parseStockEntryRequest";
import { lockCompany } from "../../../lib/companyLocks";

type Entry = Extract<Awaited<ReturnType<typeof parseStockEntryRequest>>, { done: false }>;
type Item = {
  productId?: number | string | null;
  qty?: number | string | null;
  quantity?: number | string | null;
  weightPerBale?: number | string | null;
  weightPerBaleKg?: number | string | null;
  finalizedBy?: number | string | null;
  productionPositionId?: number | string | null;
  overrideLogoId?: number | string | null;
};

export function pendingRow(row: FactoryPendingBale) {
  return { ...row, referenceNumber: pendingBaleReference(row.id) };
}

export async function savePendingBales(
  tx: DbTransaction,
  entry: Entry,
  requestId: string,
  logoId: number | null,
  date: string
) {
  const { companyId, erpLocationId, mixBatchId } = entry;
  const items: Item[] = entry.items;
  await lockCompany(tx, "priorityScan", companyId);
  const existing = await tx
    .select()
    .from(factoryPendingBales)
    .where(and(eq(factoryPendingBales.companyId, companyId), eq(factoryPendingBales.requestId, requestId)))
    .orderBy(factoryPendingBales.requestIndex);
  if (existing.length) return existing.map(pendingRow);
  const quantities = items.map((item) => Number(item.qty ?? item.quantity ?? 1));
  if (
    quantities.some((qty) => !Number.isInteger(qty) || qty <= 0) ||
    quantities.reduce((a, b) => a + b, 0) > PENDING_BALE_LIMIT
  ) {
    throw new Error("Invalid pending bale quantity");
  }
  const products = await tx
    .select()
    .from(factoryBaleProducts)
    .where(
      and(
        eq(factoryBaleProducts.companyId, companyId),
        inArray(
          factoryBaleProducts.id,
          items.map((item) => Number(item.productId))
        ),
        isNull(factoryBaleProducts.deletedAt)
      )
    );
  const attributions = await resolveStockEntryProductionAttributions(
    tx,
    companyId,
    date,
    items.map((item) => ({ ...item, productId: Number(item.productId) }))
  );
  const values: (typeof factoryPendingBales.$inferInsert)[] = [];
  for (const [index, item] of items.entries()) {
    const details = {
      ...buildPendingDetails(item, products, attributions[index], logoId, mixBatchId),
      productionDate: date,
    };
    for (let i = 0; i < quantities[index]; i++) {
      values.push({ companyId, erpLocationId: Number(erpLocationId), requestId, requestIndex: values.length, details });
    }
  }
  const rows = await tx.insert(factoryPendingBales).values(values).returning();
  return rows.map(pendingRow);
}

function buildPendingDetails(
  item: Item,
  products: (typeof factoryBaleProducts.$inferSelect)[],
  attribution: Awaited<ReturnType<typeof resolveStockEntryProductionAttributions>>[number],
  logoId: number | null,
  mixBatchId: unknown
) {
  const product = products.find((p) => p.id === Number(item.productId));
  if (!product) throw new Error("Invalid pending bale product");
  const weight = parseMoneyInput(String(item.weightPerBaleKg ?? item.weightPerBale ?? ""));
  if (!weight?.gt(0)) throw new Error("Invalid pending bale weight");
  return {
    productId: product.id,
    productName: product.name,
    articleCode: product.articleCode || product.code,
    weightKg: weight.toString(),
    finalizedBy: attribution.workerId,
    workerName: attribution.workerName,
    productionPositionId: attribution.productionPositionId,
    logoId: Number(item.overrideLogoId) || logoId,
    mixBatchId: Number(mixBatchId) || null,
  };
}
