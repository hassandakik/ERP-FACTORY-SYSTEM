// Extracted from ./retailRoutes.ts (the Retail catalog import transaction).
import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { retailProductVariants, retailVariantInventory } from "@shared/schema";
import { retailStockMovements } from "@shared/schema/retailPos";
import type { DbTransaction } from "../db";
import { trackRetailStockValueTx } from "../services/retail/retailInventoryJournal";
import { writeOrdinarySackStockTx, repriceImportedResidualTx } from "../services/retail/ordinarySackStockTx";
import { lockSackPosCompanyTx } from "../services/retail/retailSackPosStockTx";
import { lockInventoryRowExact } from "../services/retail/retailStockLedger";
import { asNumber, normalize } from "../services/retailLoadProducts";
import { defined } from "@shared/defined";
import {
  type RetailImportRow,
  type RetailImportCatalog,
  loadRetailImportCatalog,
  ensureImportProduct,
} from "../services/loadRetailImportCatalog";

/** The rows of one import, its batch key and the importing user. */
export type RetailImportContext = {
  companyId: number;
  rows: RetailImportRow[];
  importBatchKey: string;
  user: Request["user"];
};

/**
 * The row's color/size variant of the product. An existing variant must keep
 * its barcode; a new one must not take a barcode another variant owns.
 */
async function ensureImportVariant(
  tx: DbTransaction,
  companyId: number,
  row: RetailImportRow,
  product: { id: number },
  catalog: RetailImportCatalog
) {
  const variantKey = `${product.id}|${normalize(row.color)}|${normalize(row.size)}`;
  const variant = catalog.variantCache.get(variantKey);
  const barcodeOwner = catalog.existingByBarcode.get(normalize(row.barcode));

  if (variant) {
    if (normalize(variant.barcode) !== normalize(row.barcode)) {
      throw new Error(`${row.color} / ${row.size} on ${row.code} already uses barcode ${variant.barcode}`);
    }
    return { variant, created: false };
  }
  if (barcodeOwner) throw new Error(`Barcode already exists on another variant: ${row.barcode}`);

  const [createdVariant] = await tx
    .insert(retailProductVariants)
    .values({
      companyId,
      productId: product.id,
      color: row.color,
      size: row.size,
      barcode: row.barcode,
      barcodeSource: "import",
      imageUrls: row.variantImageUrl ? [row.variantImageUrl] : [],
      sku: `${row.code}-${row.color}-${row.size}`.slice(0, 191),
      cost: String(row.cost),
      sellingPrice: String(row.price),
      active: true,
    })
    .returning({ id: retailProductVariants.id, barcode: retailProductVariants.barcode });
  catalog.variantCache.set(variantKey, createdVariant);
  catalog.existingByBarcode.set(normalize(row.barcode), {
    id: createdVariant.id,
    barcode: createdVariant.barcode,
    productId: product.id,
    color: row.color,
    size: row.size,
  });
  return { variant: createdVariant, created: true };
}

/** Sets the variant's quantity and cost at the location, logs the import movement and updates its prices. */
async function writeImportStock(
  tx: DbTransaction,
  context: RetailImportContext,
  row: RetailImportRow,
  target: { variant: { id: number }; locationId: number; tracker: Awaited<ReturnType<typeof trackRetailStockValueTx>> }
) {
  const { variant, locationId, tracker } = target;
  const { companyId, importBatchKey, user } = context;
  await lockInventoryRowExact(tx, companyId, variant.id, locationId);
  const eventKey = `import:${importBatchKey}:${variant.id}:${locationId}`.slice(0, 255);
  if (await importMovementAlreadyRecorded(tx, context, row, { variantId: variant.id, locationId, eventKey })) return;
  const [previousInventory] = await tx
    .select({ quantity: retailVariantInventory.quantity })
    .from(retailVariantInventory)
    .where(
      and(
        eq(retailVariantInventory.companyId, companyId),
        eq(retailVariantInventory.variantId, variant.id),
        eq(retailVariantInventory.locationId, locationId)
      )
    )
    .limit(1);
  const quantityBefore = asNumber(previousInventory?.quantity);
  const basis = {
    companyId,
    variantId: variant.id,
    locationId,
    actor: { userId: defined(user, "importing user").id, username: user?.username },
    tracker,
    eventKey,
  };
  const traced = await writeOrdinarySackStockTx(tx, {
    ...basis,
    kind: "adjust",
    target: row.qty,
    gainCost: String(row.cost),
  });
  if (traced) await repriceImportedResidualTx(tx, basis, String(row.cost));
  else
    await tx
      .insert(retailVariantInventory)
      .values({
        companyId,
        variantId: variant.id,
        locationId,
        quantity: String(row.qty),
        averageCost: String(row.cost),
      })
      .onConflictDoUpdate({
        target: [retailVariantInventory.variantId, retailVariantInventory.locationId],
        set: {
          quantity: String(row.qty),
          averageCost: String(row.cost),
          updatedAt: new Date(),
        },
      });

  await recordImportMovementTx(tx, context, row, {
    variantId: variant.id,
    locationId,
    eventKey,
    quantityBefore,
    traced,
  });

  await tx
    .update(retailProductVariants)
    .set({
      cost: String(row.cost),
      sellingPrice: String(row.price),
      ...(row.variantImageUrl ? { imageUrls: [row.variantImageUrl] } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(retailProductVariants.id, variant.id), eq(retailProductVariants.companyId, companyId)));
}

/** Imports every row in file order and journals the stock value it changed (one journal per import). */
export async function runRetailImport(tx: DbTransaction, context: RetailImportContext) {
  const { companyId, rows, importBatchKey, user } = context;
  await lockSackPosCompanyTx(tx, companyId);
  const catalog = await loadRetailImportCatalog(tx, companyId, rows);

  let productsCreated = 0;
  let variantsCreated = 0;
  let stockRowsWritten = 0;
  // Wave 17 (D): the import sets quantities and costs; once the Retail inventory
  // opening is applied the value it changed is journalled against
  // RETAIL-INVENTORY-ADJUSTMENT (one journal per import).
  const stockValue = await trackRetailStockValueTx(tx, companyId, []);

  for (const row of rows) {
    const locationId = catalog.locationMap.get(normalize(row.location));
    if (!locationId) throw new Error(`Unknown location for this company: ${row.location}`);

    const ensuredProduct = await ensureImportProduct(tx, companyId, row, catalog);
    if (ensuredProduct.created) productsCreated += 1;

    const { variant, created: variantCreated } = await ensureImportVariant(
      tx,
      companyId,
      row,
      ensuredProduct.product,
      catalog
    );
    if (variantCreated) variantsCreated += 1;

    await stockValue.include([{ variantId: variant.id, locationId }]);
    await writeImportStock(tx, context, row, { variant, locationId, tracker: stockValue });
    stockRowsWritten += 1;
  }

  await stockValue.post({
    kind: "import",
    sourceId: importBatchKey,
    description: `Retail stock import ${importBatchKey}`.slice(0, 255),
    actor: { userId: defined(user, "importing user").id, username: user?.username ?? null },
  });
  return { rowsProcessed: rows.length, productsCreated, variantsCreated, stockRowsWritten };
}

async function importMovementAlreadyRecorded(
  tx: DbTransaction,
  context: RetailImportContext,
  row: RetailImportRow,
  target: { variantId: number; locationId: number; eventKey: string }
) {
  const { companyId, importBatchKey } = context;
  const { variantId, locationId, eventKey } = target;
  const [prior] = await tx
    .select()
    .from(retailStockMovements)
    .where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.eventKey, eventKey)))
    .limit(1);
  if (prior) {
    if (
      prior.referenceId !== importBatchKey ||
      prior.variantId !== variantId ||
      prior.locationId !== locationId ||
      Number(prior.quantityAfter) !== row.qty ||
      (prior.metadata.requestedCost !== undefined && Number(prior.metadata.requestedCost) !== row.cost)
    )
      throw Error("Import key was already used with different stock");
    return true;
  }
  return false;
}

async function recordImportMovementTx(
  tx: DbTransaction,
  context: RetailImportContext,
  row: RetailImportRow,
  target: {
    variantId: number;
    locationId: number;
    eventKey: string;
    quantityBefore: number;
    traced: Awaited<ReturnType<typeof writeOrdinarySackStockTx>>;
  }
) {
  const { companyId, importBatchKey, user } = context;
  const { variantId, locationId, eventKey, quantityBefore, traced } = target;
  const importMovement: typeof retailStockMovements.$inferInsert = {
    companyId,
    variantId: variantId,
    locationId,
    movementType: "import",
    quantityDelta: String(row.qty - quantityBefore),
    quantityBefore: String(quantityBefore),
    quantityAfter: String(row.qty),
    eventKey,
    referenceType: "retail_import",
    referenceId: importBatchKey,
    createdBy: defined(user, "importing user").id,
    createdAt: new Date(),
    metadata: {
      requestedCost: row.cost,
      ...(traced ? { sackStock: traced.allocation } : {}),
      productCode: row.code,
      color: row.color,
      size: row.size,
      barcode: row.barcode,
    },
  };
  await tx
    .insert(retailStockMovements)
    .values(importMovement)
    .onConflictDoNothing({ target: [retailStockMovements.companyId, retailStockMovements.eventKey] });
}
