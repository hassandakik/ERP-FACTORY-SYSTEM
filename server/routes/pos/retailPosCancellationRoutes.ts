import { refundThroughShiftTx } from "../../services/retail/retail-financial/refundThroughShiftTx";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireRetailLocationScope } from "./retailLocationAccess";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import type { Express } from "express";
import { and, eq, sql } from "drizzle-orm";
import { retailPosSales, retailStockOperations } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import { lineAmount, MoneyDecimal, toMoney } from "../../lib/money";
import { lockInventoryRowExact } from "../../services/retail/retailStockLedger";
import { trackRetailStockValueTx } from "../../services/retail/retailInventoryJournal";
import { lockSackPosCompanyTx } from "../../services/retail/retailSackPosStockTx";
import { loadSaleResponse } from "../../services/retail/retail-sale/retailSaleService";
import { postRetailRefundAccountingTx } from "../../services/retail/retail-financial/retailFinancialService";
import { loadCanceledSaleItems } from "../../services/pos/loadCanceledSaleItems";
import {
  cancelInput,
  verifyCancellationReplay,
  toNumber,
  cancellationGrossUnitPrice,
  restoreCanceledSaleItemTx,
} from "../../services/pos/retailSaleCancellation";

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
          calculateRefundTax();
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

          function calculateRefundTax() {
            if (sold > 0) {
              refundTaxAmount = refundTaxAmount.plus(toMoney(item.taxAmount).times(quantityToRestore).div(sold));
            }
          }
        }
        await tx
          .update(retailPosSales)
          .set({ status: "canceled", canceledAt: new Date(), updatedAt: new Date() })
          .where(eq(retailPosSales.id, saleId));
        const refunds = await refundThroughShiftTx(tx, {
          companyId,
          saleId,
          locationId: body.locationId,
          shiftId: body.shiftId ?? null,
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
