import type { z } from "zod";
import { writeOrdinarySackStockTx } from "../../services/retail/ordinarySackStockTx";
import { lockSackPosCompanyTx } from "../../services/retail/retailSackPosStockTx";
// Extracted from ./retailStockOpsRoutes.ts
import type { Express, Request, Response } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  locations,
  retailBrands,
  retailProductVariants,
  retailProducts,
  retailStockOperations,
  retailVariantInventory,
} from "@shared/schema";
import { requireAuth, requireNonPOS } from "../../auth";
import { db, type DbTransaction } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { retailReceiptInput } from "./retailStockOpsRoutesSchemas";
import { lineAmount } from "../../lib/money";
import { RETAIL_GRNI_ACCOUNT, trackRetailStockValueTx } from "../../services/retail/retailInventoryJournal";
import { requireRetailLocationScope } from "./retailLocationAccess";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import {
  addMovement,
  lockInventoryRow,
  nextAverageCost,
  setInventoryQuantity,
} from "../../services/retail/retailStockLedger";
import { ensureRetailVariant } from "../../services/retail/retail-sale/retailSaleService";

export const toNumber = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Variant identity + stock at every location, used by barcode stock operations. */
async function loadVariantStock(companyId: number, match: ReturnType<typeof eq>, allowed: number[] | null) {
  const [variant] = await db
    .select({
      variantId: retailProductVariants.id,
      productId: retailProducts.id,
      name: retailProducts.name,
      brand: retailBrands.name,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      barcode: retailProductVariants.barcode,
      barcodeSource: retailProductVariants.barcodeSource,
      sku: retailProductVariants.sku,
      cost: retailProductVariants.cost,
      sellingPrice: retailProductVariants.sellingPrice,
      imageUrls: retailProductVariants.imageUrls,
      productImageUrls: retailProducts.imageUrls,
      active: retailProductVariants.active,
      productActive: retailProducts.active,
    })
    .from(retailProductVariants)
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
    .where(and(eq(retailProductVariants.companyId, companyId), match))
    .limit(1);
  if (!variant) return null;
  const stocks = await db
    .select({
      locationId: locations.id,
      locationName: locations.name,
      quantity: retailVariantInventory.quantity,
    })
    .from(retailVariantInventory)
    .innerJoin(locations, eq(locations.id, retailVariantInventory.locationId))
    .where(
      and(
        eq(retailVariantInventory.companyId, companyId),
        eq(retailVariantInventory.variantId, variant.variantId),
        allowed ? inArray(retailVariantInventory.locationId, allowed) : undefined
      )
    )
    .orderBy(locations.name);
  const { productImageUrls, productActive, ...rest } = variant;
  const variantImages = Array.isArray(rest.imageUrls) ? rest.imageUrls : [];
  return {
    ...rest,
    brand: rest.brand ?? "Other / No Brand",
    active: Boolean(rest.active && productActive),
    // Exact variant images first, then generic style images; no sibling colors/sizes.
    imageUrls: [...variantImages, ...(Array.isArray(productImageUrls) ? productImageUrls : [])],
    cost: toNumber(rest.cost),
    sellingPrice: toNumber(rest.sellingPrice),
    stocks: stocks.map((stock) => ({ ...stock, quantity: toNumber(stock.quantity) })),
    totalQuantity: stocks.reduce((sum, stock) => sum + toNumber(stock.quantity), 0),
  };
}

export function registerRetailStockReceiptRoutes(app: Express) {
  /** Barcode lookup for stock operations: exact variant plus its stock at every location (archived included). */
  app.get("/api/retail/stock/lookup", requireAuth, requireNonPOS, lookupRetailStock);

  /** Receive / restock: increases the exact variant at one location and updates its average cost. */
  app.post(
    "/api/pos/retail/receipts",
    requireAuth,
    requireNonPOS,
    validateRequest(retailReceiptInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const body = validatedInput(req, retailReceiptInput).body;
        const userId = currentUserId(req);
        if (!(await requireRetailLocationScope(req, res, companyId, body.locationId))) return;
        await ensureCompanyLocation(companyId, body.locationId);
        const variant = await ensureRetailVariant(db, companyId, body.variantId);
        const unitCost = body.unitCost ?? toNumber(variant.cost);

        const result = await db.transaction(async (tx) => {
          await lockSackPosCompanyTx(tx, companyId);
          const [operation] = await beginStockReceipt(tx, companyId, body, userId, unitCost);
          if (!operation) return { replayed: true };
          const stock = await lockInventoryRow(tx, companyId, body.variantId, body.locationId);
          // Wave 17 (D): the value received is journalled once the Retail inventory opening is applied.
          const stockValue = await trackRetailStockValueTx(tx, companyId, [
            { variantId: body.variantId, locationId: body.locationId },
          ]);
          const after = stock.quantity + body.quantity;
          const averageCost = nextAverageCost(stock.quantity, stock.averageCost, body.quantity, unitCost);
          const tracked = await writeOrdinarySackStockTx(tx, {
            companyId,
            kind: "adjust",
            target: after,
            variantId: body.variantId,
            locationId: body.locationId,
            actor: { userId, username: req.user?.username },
            eventKey: "receive-stock:" + operation.id,
            tracker: stockValue,
            gainCost: String(unitCost),
          });
          if (!tracked) await setInventoryQuantity(tx, companyId, body.variantId, body.locationId, after, averageCost);
          await addMovement(tx, {
            companyId,
            variantId: body.variantId,
            locationId: body.locationId,
            movementType: "receive",
            quantityDelta: body.quantity,
            before: stock.quantity,
            after,
            eventKey: `receive:${operation.id}`,
            referenceType: "retail_receive",
            referenceId: operation.id,
            createdBy: userId,
            metadata: {
              ...(tracked ? { sackStock: tracked.allocation } : {}),
              reason: body.notes || "Stock received",
              reference: body.reference ?? null,
              unitCost,
            },
          });
          const receivedValue = lineAmount(body.quantity, unitCost);
          await stockValue.post({
            kind: "receipt",
            sourceId: operation.id,
            description: `Retail stock receipt #${operation.id}`,
            actor: { userId, username: req.user?.username ?? null },
            contra: [
              {
                accountCode: RETAIL_GRNI_ACCOUNT,
                amount: receivedValue.negated(),
                narration: `Retail stock receipt #${operation.id} · received not invoiced`,
              },
            ],
          });
          return { replayed: false, operationId: operation.id, quantity: after };
        });
        res.status(result.replayed ? 200 : 201).json(result);
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function beginStockReceipt(
  tx: DbTransaction,
  companyId: number,
  body: z.infer<typeof retailReceiptInput.body>,
  userId: string,
  unitCost: number
) {
  return await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: "receive",
      idempotencyKey: body.idempotencyKey,
      referenceId: body.reference ?? null,
      createdBy: userId,
      metadata: { locationId: body.locationId, variantId: body.variantId, unitCost, notes: body.notes ?? null },
    })
    .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] })
    .returning({ id: retailStockOperations.id });
}

async function lookupRetailStock(req: Request, res: Response) {
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;
    const scope = await requireRetailLocationScope(req, res, companyId);
    if (!scope) return;
    const barcode = String(req.query.barcode ?? "").trim();
    const variantId = Number(req.query.variantId);
    let result = null;
    if (barcode) {
      result =
        (await loadVariantStock(companyId, eq(retailProductVariants.barcode, barcode), scope.locations)) ??
        (await loadVariantStock(
          companyId,
          sql`lower(${retailProductVariants.barcode}) = lower(${barcode})`,
          scope.locations
        ));
    } else if (Number.isInteger(variantId) && variantId > 0) {
      result = await loadVariantStock(companyId, eq(retailProductVariants.id, variantId), scope.locations);
    } else {
      return res.status(400).json({ message: "Barcode is required" });
    }
    if (!result) return res.status(404).json({ code: "BARCODE_NOT_FOUND", message: "Barcode not found" });
    res.json(result);
  } catch (error) {
    res.status(400).json({ message: getErrorMessage(error) });
  }
}
