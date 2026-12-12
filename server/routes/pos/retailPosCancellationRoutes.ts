import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireRetailLocationScope } from "./retailLocationAccess";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import type { Express } from "express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { retailPosSaleItems, retailPosSales, retailStockOperations } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db, type DbTransaction } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import {
  emptyQuery,
  positiveIntParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import { lineAmount, MoneyDecimal, toMoney } from "../../lib/money";
import {
  addMovement,
  lockInventoryRowExact,
  nextAverageCost,
  setInventoryQuantity,
} from "../../services/retail/retailStockLedger";
import { trackRetailStockValueTx } from "../../services/retail/retailInventoryJournal";
import { lockSackPosCompanyTx } from "../../services/retail/retailSackPosStockTx";
import { returnSackPosStockTx, restoreLegacyReturnAlongsideSacksTx } from "../../services/retail/retailSackPosReturnTx";

import { loadSaleResponse } from "../../services/retail/retail-sale/retailSaleService";
import {
  postRetailRefundAccountingTx,
  refundRetailPaymentsTx,
  validateRetailShiftTx,
} from "../../services/retail/retail-financial/retailFinancialService";

const idempotencyKeySchema = z.string().trim().min(8).max(191);

const cancelInput = {
  params: z.strictObject({ saleId: positiveIntParam }),
  query: emptyQuery,
  body: z.strictObject({
    locationId: z.coerce.number().int().positive(),
    idempotencyKey: idempotencyKeySchema,
    shiftId: z.coerce.number().int().positive().optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  }),
} satisfies RequestSchemas;

function toNumber(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Cancels a whole retail sale: restores stock, refunds tenders and reverses its journal. */
export function registerRetailPosCancellationRoute(app: Express): void {
  app.post("/api/pos/retail/sales/:saleId/cancel", requireAuth, validateRequest(cancelInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const { params, body } = validatedInput(req, cancelInput);
      const saleId = params.saleId;
      const scope = await requireRetailLocationScope(req, res, companyId, body.locationId);
      if (!scope) return;
      await ensureCompanyLocation(companyId, body.locationId);
      const showCost =
        !hasRolePermission(scope.role, "pos.terminal") && (await hasCompanyFeaturePermissions(req, ["fld_cost_price"]));
      const userId = currentUserId(req);
      const result = await db.transaction(async (tx) => {
        await lockSackPosCompanyTx(tx, companyId);
        await tx.execute(
          sql`select id from retail_pos_sales where id = ${saleId} and company_id = ${companyId} for update`
        );
        const [sale] = await tx
          .select({ id: retailPosSales.id, locationId: retailPosSales.locationId, status: retailPosSales.status })
          .from(retailPosSales)
          .where(and(eq(retailPosSales.id, saleId), eq(retailPosSales.companyId, companyId)))
          .limit(1);
        if (!sale) throw new Error("Retail sale not found");
        if (sale.locationId !== body.locationId)
          throw new Error("Cancellation location must match the original sale location");
        const [operation] = await tx
          .insert(retailStockOperations)
          .values({
            companyId,
            operationType: "cancellation",
            idempotencyKey: body.idempotencyKey,
            referenceId: String(saleId),
            createdBy: userId,
            metadata: { reason: body.reason ?? null },
          })
          .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] })
          .returning({ id: retailStockOperations.id });
        if (!operation) {
          await verifyCancellationReplay(tx, companyId, saleId, body.idempotencyKey);
          return { replayed: true };
        }

        if (sale.status === "canceled") return { replayed: true };

        const saleItems = await loadCanceledSaleItems(tx, companyId, saleId);
        // Exact money (wave 17 C).
        let refundAmount = new MoneyDecimal(0);
        let refundTaxAmount = new MoneyDecimal(0);
        let restoredCost = new MoneyDecimal(0);
        for (const variantId of [...new Set(saleItems.map((item) => item.variantId))].sort((a, b) => a - b))
          await lockInventoryRowExact(tx, companyId, variantId, sale.locationId);
        const stockValue = await trackRetailStockValueTx(
          tx,
          companyId,
          saleItems.map((item) => ({ variantId: item.variantId, locationId: sale.locationId }))
        );
        for (const item of saleItems) {
          const sold = toNumber(item.quantity);
          const quantityToRestore = Math.max(0, sold - toNumber(item.returnedQuantity));
          if (quantityToRestore <= 0) continue;
          // Refund what was paid: the tax-inclusive gross price, as returns do.
          const grossPerUnit = cancellationGrossUnitPrice(item);
          refundAmount = refundAmount.plus(lineAmount(quantityToRestore, grossPerUnit));
          if (sold > 0) {
            refundTaxAmount = refundTaxAmount.plus(toMoney(item.taxAmount).times(quantityToRestore).div(sold));
          }
          const restored = await restoreCanceledSaleItemTx(tx, item, quantityToRestore, {
            companyId,
            saleId,
            locationId: sale.locationId,
            stockValue,
            operationId: operation.id,
            userId,
            reason: body.reason,
          });
          restoredCost = restoredCost.plus(restored);
        }
        await tx
          .update(retailPosSales)
          .set({ status: "canceled", canceledAt: new Date(), updatedAt: new Date() })
          .where(eq(retailPosSales.id, saleId));
        const shift = await validateRetailShiftTx(tx, {
          companyId,
          locationId: body.locationId,
          userId,
          shiftId: body.shiftId ?? null,
        });
        const refunds = await refundRetailPaymentsTx(tx, {
          companyId,
          saleId,
          locationId: body.locationId,
          shiftId: shift?.id ?? null,
          refundAmount,
          idempotencyKey: body.idempotencyKey,
          userId,
        });
        const cancelPosting = await postRetailRefundAccountingTx(tx, {
          companyId,
          locationId: body.locationId,
          saleId,
          sourceType: "retail-pos-cancel",
          sourceId: String(saleId),
          idempotencyKey: `retail-pos-cancel:${saleId}`,
          refundAmount,
          refundTaxAmount: refundTaxAmount.toDecimalPlaces(6),
          restoredCost,
          refunds,
          userId,
          username: req.user?.username ?? null,
        });
        await stockValue.post({
          kind: "cancel",
          sourceId: saleId,
          description: `Retail cancellation of sale #${saleId}`,
          actor: { userId, username: req.user?.username ?? null },
          alreadyDebited: cancelPosting.costReversed ? restoredCost : undefined,
        });
        return {
          replayed: false,
          operationId: operation.id,
          refundAmount: refundAmount.toNumber(),
          ...(showCost ? { restoredCost: restoredCost.toNumber() } : {}),
        };
      });
      res.status(result.replayed ? 200 : 201).json({ ...result, sale: await loadSaleResponse(companyId, saleId) });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}

async function restoreCanceledSaleItemTx(
  tx: DbTransaction,
  item: Pick<typeof retailPosSaleItems.$inferSelect, "id" | "variantId" | "quantity" | "returnedQuantity" | "unitCost">,
  quantityToRestore: number,
  context: CancellationStockContext
) {
  const { companyId, saleId, locationId, stockValue, operationId, userId, reason } = context;
  const exactStock = await lockInventoryRowExact(tx, companyId, item.variantId, locationId);
  const stock = { quantity: toNumber(exactStock.quantity), averageCost: toNumber(exactStock.averageCost) };
  const tracked = await returnSackPosStockTx(tx, {
    companyId,
    saleId,
    saleItemId: item.id,
    variantId: item.variantId,
    locationId: locationId,
    sold: item.quantity,
    alreadyReturned: item.returnedQuantity,
    unitCost: item.unitCost,
    quantity: quantityToRestore,
    restock: true,
    stock: exactStock,
  });

  let after: number | string = tracked?.after ?? stock.quantity + quantityToRestore;
  if (tracked) {
    stockValue.adjustSackReturnDelta?.(
      { variantId: item.variantId, locationId: locationId },
      tracked.projectionAdjustment
    );
  } else {
    const legacyAfter = await restoreLegacyReturnAlongsideSacksTx(tx, {
      companyId,
      variantId: item.variantId,
      locationId: locationId,
      quantity: quantityToRestore,
      unitCost: item.unitCost,
      stock: exactStock,
    });
    if (legacyAfter !== null) after = legacyAfter;
    else
      await setInventoryQuantity(
        tx,
        companyId,
        item.variantId,
        locationId,
        after,
        nextAverageCost(stock.quantity, stock.averageCost, quantityToRestore, toNumber(item.unitCost))
      );
  }
  await addMovement(tx, {
    companyId,
    variantId: item.variantId,
    locationId: locationId,
    movementType: "cancellation",
    quantityDelta: quantityToRestore,
    before: tracked ? exactStock.quantity : stock.quantity,
    after,
    eventKey: `cancellation:${operationId}:${item.id}`,
    referenceType: "retail_pos_sale",
    referenceId: saleId,
    createdBy: userId,
    metadata: {
      saleItemId: item.id,
      reason: reason ?? null,
      returnedQuantity: quantityToRestore,
      restocked: true,
      ...(tracked ? { sackReturnAllocation: tracked.evidence } : {}),
    },
  });
  return tracked?.costValue ?? lineAmount(quantityToRestore, item.unitCost);
}

async function verifyCancellationReplay(tx: DbTransaction, companyId: number, saleId: number, idempotencyKey: string) {
  const [prior] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, idempotencyKey))
    )
    .limit(1);
  if (!prior || prior.operationType !== "cancellation" || prior.referenceId !== String(saleId))
    throw Error("Cancellation request ID already used for a different operation");
}

async function loadCanceledSaleItems(tx: DbTransaction, companyId: number, saleId: number) {
  return tx
    .select({
      id: retailPosSaleItems.id,
      variantId: retailPosSaleItems.variantId,
      quantity: retailPosSaleItems.quantity,
      returnedQuantity: retailPosSaleItems.returnedQuantity,
      unitPrice: retailPosSaleItems.unitPrice,
      grossUnitPrice: retailPosSaleItems.grossUnitPrice,
      taxAmount: retailPosSaleItems.taxAmount,
      unitCost: retailPosSaleItems.unitCost,
    })
    .from(retailPosSaleItems)
    .where(and(eq(retailPosSaleItems.saleId, saleId), eq(retailPosSaleItems.companyId, companyId)));
}

type CancellationStockContext = {
  companyId: number;
  saleId: number;
  locationId: number;
  stockValue: Awaited<ReturnType<typeof trackRetailStockValueTx>>;
  operationId: number;
  userId: string;
  reason?: string | null;
};

function cancellationGrossUnitPrice(
  item: Pick<typeof retailPosSaleItems.$inferSelect, "grossUnitPrice" | "unitPrice">
) {
  const gross = toMoney(item.grossUnitPrice);
  return gross.gt(0) ? gross : toMoney(item.unitPrice);
}
