// Factory POS sale void (DELETE /api/factory/pos/sales/:id): put back the
// bales, take the sale's cost of sales, daybook rows, receivables and receipt
// voucher out of the books, mark it VOIDED and audit it, in one transaction.
import type { Request } from "express";
import { db } from "../../../db";
import { factoryPosSales, factoryPosSaleItems } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { takeFactoryBalesTx } from "../factoryStockState";
import { removeFactoryPosCogsTx } from "../../accounting/perpetualInventory/factoryPosCogs";
import { releasePosSaleBalesTx } from "./factoryPosSaleBales";
import { reverseFactoryPosSaleFinancialsTx } from "./factoryPosSaleFinancials";
import { writeAuditEvent } from "../../audit/auditService";
import type { ActiveCompanyPermissionContext } from "../../security/activeCompanyPermissionContext";
import type { FactoryAccessDecision } from "../../../lib/factoryAccessControl";
import { assertRefSacPosScope, lockRefSacSaleReversalTx, releaseRefSacSaleTx } from "../refSacPos";
import { HttpError } from "../../../lib/httpError";
import { FactoryPosSaleRefusalError } from "../../accounting/factoryPosReceipt";
import { FactoryPosAccessDeniedError } from "./factoryPosSaleCreate";

export interface FactoryPosSaleVoidRequest {
  /** The session's factory company (or current company). */
  companyId: number | undefined;
  saleId: number;
  actor: { userId: Request["session"]["userId"]; username: Request["session"]["username"] };
  /** A REF SAC sale needs the factory POS page and the active company's permission context. */
  refSac: {
    authorize: () => Promise<FactoryAccessDecision>;
    permissionContext: () => Promise<ActiveCompanyPermissionContext>;
  };
}

/** Voids a factory POS sale. Refusals before any write are FactoryPosSaleRefusalErrors. */
export async function voidFactoryPosSale({ companyId, saleId, actor, refSac }: FactoryPosSaleVoidRequest) {
  if (!companyId) throw new FactoryPosSaleRefusalError(400, "No company selected");
  const [sale] = await db
    .select()
    .from(factoryPosSales)
    .where(and(eq(factoryPosSales.id, saleId), eq(factoryPosSales.companyId, companyId)));
  if (!sale) throw new FactoryPosSaleRefusalError(404, "Sale not found");
  if (sale.status === "VOIDED") throw new FactoryPosSaleRefusalError(400, "Sale already voided");
  if (sale.hasRefSacs) {
    const access = await refSac.authorize();
    if (!access.allowed) throw new FactoryPosAccessDeniedError(403, access.message, access.code);
  }
  const refContext = sale.hasRefSacs ? await refSac.permissionContext() : null;
  if (refContext) assertRefSacPosScope(refContext, companyId, sale.locationId);
  await db.transaction(async (tx) => {
    let refRows: Awaited<ReturnType<typeof lockRefSacSaleReversalTx>> | null = null;
    if (refContext) {
      const [lockedSale] = await tx
        .select({ status: factoryPosSales.status, hasRefSacs: factoryPosSales.hasRefSacs })
        .from(factoryPosSales)
        .where(and(eq(factoryPosSales.companyId, companyId), eq(factoryPosSales.id, saleId)))
        .for("update");
      if (!lockedSale?.hasRefSacs || lockedSale.status !== "COMPLETED")
        throw new HttpError(409, "Sale is no longer reversible.");
      refRows = await lockRefSacSaleReversalTx(tx, companyId, saleId);
    }
    // Perpetual inventory (wave 8.4): a voided sale takes its cost-of-sales journal with it.
    await removeFactoryPosCogsTx(tx, companyId, saleId);
    // Wave 11: put back exactly the bales the sale recorded. A sale written
    // before that record falls back to re-opening the most recent SOLD bales
    // of each product at its location.
    const released = await releasePosSaleBalesTx(tx, companyId, saleId);
    if (refRows && released.restored.length !== refRows.ordinaryBaleCount) {
      throw new HttpError(
        409,
        "Ordinary bale links do not match this mixed REF SAC sale. No stock or accounting changes were committed."
      );
    }
    const items =
      released.legacy && !sale.hasRefSacs
        ? await tx.select().from(factoryPosSaleItems).where(eq(factoryPosSaleItems.saleId, saleId))
        : [];
    for (const item of items) {
      if (item.productId && sale.locationId) {
        // Re-open the most recently SOLD bales for that product at that location
        await takeFactoryBalesTx(tx, {
          companyId,
          productId: item.productId,
          locationId: sale.locationId,
          fromStatus: "SOLD",
          toStatus: "IN_STOCK",
          count: item.quantity,
          newestFirst: true,
        });
      }
    }
    // Take the sale's daybook rows (main #2129), its operational receivable
    // rows (wave 14) and its revenue/receipt voucher (wave 8.4: FPOS-RCPT-{sale}
    // or a legacy FPOS-{sale}-{timestamp}, retired) back out of the books.
    await reverseFactoryPosSaleFinancialsTx(tx, companyId, saleId);
    // Mark sale as voided
    await tx
      .update(factoryPosSales)
      .set({ status: "VOIDED" })
      .where(and(eq(factoryPosSales.id, saleId), eq(factoryPosSales.companyId, companyId)));
    if (refContext && refRows)
      await releaseRefSacSaleTx(tx, refContext, saleId, refRows.sacks, actor.username || refContext.userId);
    // Phase 21 (B): the void was unaudited; its audit row (the sale and its
    // lines as they were) commits with it.
    const saleItems = await tx.select().from(factoryPosSaleItems).where(eq(factoryPosSaleItems.saleId, saleId));
    const buildWriteAuditEventInput = (): Parameters<typeof writeAuditEvent>[0] => ({
        userId: actor.userId ?? undefined,
        username: actor.username ?? undefined,
        companyId,
        action: "void",
        tableName: "factory_pos_sales",
        recordId: saleId,
        recordIdentifier: `Factory POS sale #${saleId}`,
        changes: {
          status: { old: sale.status, new: "VOIDED" },
          sale: { old: sale },
          items: { old: saleItems },
        },
      });
    await writeAuditEvent(
      buildWriteAuditEventInput(),
      tx
    );
  });
}
