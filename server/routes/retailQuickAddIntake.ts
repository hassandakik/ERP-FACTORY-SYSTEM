// Extracted from ./registerRetailQuickAddRoutes.ts (the quick-add intake transaction and its label response).
import { and, eq } from "drizzle-orm";
import { retailProductVariants, retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../db";
import { allocateRetailBarcodes } from "../services/retail/retailBarcodeService";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "../services/retail/retailStockLedger";
import { RETAIL_GRNI_ACCOUNT, trackRetailStockValueTx } from "../services/retail/retailInventoryJournal";
import { lineAmount } from "../lib/money";
import { loadLabelRows, normalize, toNumber, type RetailQuickAddInput } from "./validateQuickAddVariants";
import {
  assertQuickAddVariantsAreNew,
  assertTypedBarcodesAreFree,
  findOrCreateRetailStyle,
  resolveQuickAddBrand,
} from "./retailQuickAddStyle";
import { defined } from "@shared/defined";

type QuickAddVariant = RetailQuickAddInput["variants"][number];

/** The company, user and request input of one quick-add intake. */
export type RetailQuickAddContext = {
  companyId: number;
  userId: string;
  username: string | null;
  input: RetailQuickAddInput;
};

type QuickAddResult = { replayed: boolean; productId: number; variantIds: number[]; createdProduct: boolean };

/** Claims the idempotency key; returns the new operation, or null when the key was already used. */
async function claimQuickAddOperation(tx: DbTransaction, context: RetailQuickAddContext) {
  const { companyId, userId, input } = context;
  const [operation] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: "quick_add",
      idempotencyKey: input.idempotencyKey,
      createdBy: userId,
      metadata: { locationId: input.locationId },
    })
    .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] })
    .returning({ id: retailStockOperations.id });
  return operation ?? null;
}

/** The result recorded by the earlier intake that used this idempotency key. */
async function replayQuickAdd(tx: DbTransaction, context: RetailQuickAddContext): Promise<QuickAddResult> {
  const { companyId, input } = context;
  const [previous] = await tx
    .select({ referenceId: retailStockOperations.referenceId, metadata: retailStockOperations.metadata })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.idempotencyKey, input.idempotencyKey)
      )
    )
    .limit(1);
  const variantIds = Array.isArray(previous?.metadata?.variantIds) ? (previous.metadata.variantIds as number[]) : [];
  return { replayed: true, productId: Number(previous?.referenceId ?? 0), variantIds, createdProduct: false };
}

async function insertQuickAddVariant(
  tx: DbTransaction,
  companyId: number,
  productId: number,
  variant: QuickAddVariant,
  barcode: string
) {
  const [created] = await tx
    .insert(retailProductVariants)
    .values({
      companyId,
      productId,
      color: variant.color,
      size: variant.size,
      barcode,
      barcodeSource: variant.barcode ? "manual" : "generated",
      imageUrls: variant.imageUrls,
      sku: variant.sku || null,
      cost: String(variant.cost),
      sellingPrice: String(variant.sellingPrice),
      lowStockThreshold: String(variant.lowStockThreshold),
      active: true,
    })
    .returning({ id: retailProductVariants.id });
  return created;
}

/** Opens a new variant's stock at the intake location, with its movement and inventory journal. */
async function receiveQuickAddVariantStock(
  tx: DbTransaction,
  context: RetailQuickAddContext,
  receipt: { operation: { id: number }; created: { id: number }; productId: number; barcode: string },
  variant: QuickAddVariant
) {
  const { companyId, userId, username, input } = context;
  const { operation, created, productId, barcode } = receipt;
  const stock = await lockInventoryRow(tx, companyId, created.id, input.locationId);
  // Wave 17 (D): the intake is journalled (Dr Retail inventory / Cr RETAIL-GRNI) once the opening is applied.
  const stockValue = await trackRetailStockValueTx(tx, companyId, [
    { variantId: created.id, locationId: input.locationId },
  ]);
  const after = stock.quantity + variant.quantity;
  await setInventoryQuantity(tx, companyId, created.id, input.locationId, after, variant.cost);
  if (variant.quantity > 0) {
    await addMovement(tx, {
      companyId,
      variantId: created.id,
      locationId: input.locationId,
      movementType: "receive",
      quantityDelta: variant.quantity,
      before: stock.quantity,
      after,
      eventKey: `quick-add:${operation.id}:${created.id}`,
      referenceType: "retail_quick_add",
      referenceId: operation.id,
      createdBy: userId,
      metadata: { reason: "New item intake", productId, barcode },
    });
  }
  await stockValue.post({
    kind: "intake",
    sourceId: `${operation.id}-${created.id}`,
    description: `Retail new item intake #${operation.id} · variant ${created.id}`,
    actor: { userId, username },
    contra: [
      {
        accountCode: RETAIL_GRNI_ACCOUNT,
        amount: lineAmount(variant.quantity, variant.cost).negated(),
        narration: `Retail new item intake #${operation.id} · received not invoiced`,
      },
    ],
  });
}

/**
 * One idempotent intake: replays a used key, otherwise resolves the brand and
 * style, refuses existing variants and barcodes, then creates and receives
 * every variant and records the result on the operation.
 */
export async function runRetailQuickAdd(tx: DbTransaction, context: RetailQuickAddContext): Promise<QuickAddResult> {
  const { companyId, input } = context;
  const operation = await claimQuickAddOperation(tx, context);
  if (!operation) return replayQuickAdd(tx, context);

  const brand = await resolveQuickAddBrand(tx, companyId, input);
  const { productId, createdProduct } = await findOrCreateRetailStyle(tx, companyId, brand, input);
  await assertQuickAddVariantsAreNew(tx, companyId, productId, input);
  const typedBarcodes = await assertTypedBarcodesAreFree(tx, companyId, input);

  const generated = await allocateRetailBarcodes(
    tx,
    companyId,
    input.variants.filter((variant) => !variant.barcode).length,
    new Set(typedBarcodes)
  );
  const variantIds: number[] = [];
  for (const variant of input.variants) {
    const barcode = variant.barcode || defined(generated.shift(), "allocated retail barcode");
    const created = await insertQuickAddVariant(tx, companyId, productId, variant, barcode);
    variantIds.push(created.id);
    await receiveQuickAddVariantStock(tx, context, { operation, created, productId, barcode }, variant);
  }

  await tx
    .update(retailStockOperations)
    .set({ referenceId: String(productId), metadata: { locationId: input.locationId, productId, variantIds } })
    .where(eq(retailStockOperations.id, operation.id));
  return { replayed: false, productId, variantIds, createdProduct };
}

/** Label rows for the intake's variants, with the units received of each so one tag prints per unit. */
export async function quickAddLabelVariants(companyId: number, result: QuickAddResult, input: RetailQuickAddInput) {
  const variants = result.variantIds.length ? await loadLabelRows(companyId, result.variantIds) : [];
  return variants.map((variant) => ({
    ...variant,
    sellingPrice: toNumber(variant.sellingPrice),
    // Units received in this intake, so the label dialog can print one tag per unit.
    receivedQuantity:
      input.variants.find(
        (entry) =>
          normalize(entry.color) === normalize(variant.color) && normalize(entry.size) === normalize(variant.size)
      )?.quantity ?? 0,
  }));
}
