// Extracted from ./goldenCoastPosSettlementDeleteRoute.ts
import type { Request } from "express";
import { and, eq, ilike, inArray, sql } from "drizzle-orm";
import {
  accountingPostingRequests,
  intercompanyPaymentRequests,
  salesItems,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { applyEmployeeBalanceDeltasTx } from "../../services/accounting/employeeBalancePosting";
import { removeFactoryDaybookMirrorTx } from "../../services/accounting/factoryDaybookMirrorRemoval";
import { reverseVoucherStockTx } from "../../services/inventory/voucher-stock-reversal/voucherStockReversal";
import { buildVoucherChangesForDelete, logAudit, snapshotVoucherEntries } from "../helpers/_helpers";
import type { loadGoldenCoastSettlementForDelete } from "../../services/vouchers/loadGoldenCoastSettlementForDelete";
import {
  GOLDEN_COAST_POS_SETTLEMENT_SOURCE_TYPE,
  parseSettlementSourceId,
  isSameManualCashLifecycle,
  type ParsedSettlementSource,
} from "../../services/vouchers/loadGoldenCoastSettlementForDelete";
import { defined } from "@shared/defined";

export function isExactClientPrefix(sourceId: string, clientSaleId: string): boolean {
  return sourceId.startsWith(`${clientSaleId}:`);
}

export function deleteGoldenCoastPosSettlement(
  { pairCompanyIds }: Pick<Awaited<ReturnType<typeof loadGoldenCoastSettlementForDelete>>, "pairCompanyIds">,
  voucherId: number,
  companyId: number,
  clientSaleId: string,
  sourcePosDelete: boolean,
  anchor: ParsedSettlementSource,
  req: Request,
  userId: string | undefined
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
          SELECT id FROM vouchers
          WHERE id = ${voucherId} AND company_id = ${companyId}
          FOR UPDATE
        `);

    const [lockedRequestedVoucher] = await tx
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
      .limit(1);
    if (!lockedRequestedVoucher) throw new Error("Voucher not found");
    if (lockedRequestedVoucher.deletedAt) {
      return {
        replayed: true,
        requestedVoucher: lockedRequestedVoucher,
        requestedEntries: [] as (typeof voucherEntries.$inferSelect)[],
        linkedVoucherIds: [] as number[],
      };
    }

    const markerRowsRaw = await tx
      .select({
        id: accountingPostingRequests.id,
        companyId: accountingPostingRequests.companyId,
        voucherId: accountingPostingRequests.voucherId,
        sourceId: accountingPostingRequests.sourceId,
      })
      .from(accountingPostingRequests)
      .where(
        and(
          eq(accountingPostingRequests.sourceType, GOLDEN_COAST_POS_SETTLEMENT_SOURCE_TYPE),
          inArray(accountingPostingRequests.companyId, pairCompanyIds),
          ilike(accountingPostingRequests.sourceId, `${clientSaleId}:%`)
        )
      );

    const markerRows = markerRowsRaw
      .map((row) => ({
        id: Number(row.id),
        companyId: Number(row.companyId),
        voucherId: Number(row.voucherId),
        sourceId: String(row.sourceId),
      }))
      .filter((row) => isExactClientPrefix(row.sourceId, clientSaleId))
      .filter((row) => {
        const parsed = parseSettlementSourceId(row.sourceId);
        if (!parsed || parsed.clientSaleId !== clientSaleId) return false;
        if (sourcePosDelete) return true;
        return isSameManualCashLifecycle(anchor, parsed);
      });

    const linkedVoucherIds = [...new Set(markerRows.map((row) => row.voucherId))];
    const requestedEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));

    if (sourcePosDelete) {
      // Wave 11: the sold stock comes back with exactly the value it
      // relieved, and the sale's COGS journal (if the company is not a
      // supplier partner, the only case that posts one) leaves with it.
      await reverseVoucherStockTx(tx, {
        companyId,
        voucher: {
          id: voucherId,
          voucherType: "Sales",
          voucherNumber: lockedRequestedVoucher.voucherNumber,
          optional: lockedRequestedVoucher.optional,
          locationId: lockedRequestedVoucher.locationId,
        },
        occurredAt: new Date().toISOString(),
        actor: {
          userId: req.session.userId,
          username: req.session.username,
          reason: `Delete voucher ${lockedRequestedVoucher.voucherNumber}`,
        },
        sourcePrefix: "voucher_delete",
        keyPrefix: "voucher-delete",
      });

      await tx.delete(salesItems).where(eq(salesItems.voucherId, voucherId));
      await applyEmployeeBalanceDeltasTx({
        tx,
        companyId,
        entries: requestedEntries,
        direction: "reverse",
        missingEmployeeBehavior: "skip",
      });
      await tx
        .delete(intercompanyPaymentRequests)
        .where(
          and(
            eq(intercompanyPaymentRequests.fromVoucherId, voucherId),
            eq(intercompanyPaymentRequests.status, "pending")
          )
        );
      await removeFactoryDaybookMirrorTx({ tx, companyId, voucherId });
      await tx
        .update(vouchers)
        .set({ deletedAt: new Date() })
        .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)));
    }

    // Remove idempotency markers first. The vouchers themselves are kept as
    // soft-deleted audit history, while balances/daybook views stop seeing
    // them immediately. The marker removal also makes a later legitimate
    // POS edit able to recreate a manually removed cash transfer cleanly.
    if (markerRows.length > 0) {
      await tx.delete(accountingPostingRequests).where(
        inArray(
          accountingPostingRequests.id,
          markerRows.map((row) => row.id)
        )
      );
    }

    for (const linkedVoucherId of linkedVoucherIds) {
      const marker = markerRows.find((row) => row.voucherId === linkedVoucherId);
      if (!marker) continue;
      const [linkedVoucher] = await tx
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.id, linkedVoucherId), eq(vouchers.companyId, marker.companyId)))
        .limit(1);
      if (!linkedVoucher || linkedVoucher.deletedAt) continue;
      if (!String(linkedVoucher.voucherNumber || "").startsWith("GC-POS-")) {
        logger.error("Golden Coast POS delete refused a non-programme linked voucher", {
          companyId: marker.companyId,
          linkedVoucherId,
          voucherNumber: linkedVoucher.voucherNumber,
        });
        throw new Error("Voucher not found");
      }
      await removeFactoryDaybookMirrorTx({ tx, companyId: marker.companyId, voucherId: linkedVoucherId });
      await tx
        .update(vouchers)
        .set({ deletedAt: new Date() })
        .where(and(eq(vouchers.id, linkedVoucherId), eq(vouchers.companyId, marker.companyId)));
    }

    // Wave 16 (B): audited in the deleting transaction, with the linked
    // programme vouchers it retired; an audit failure rolls the delete back.
    const entrySnapshot = await snapshotVoucherEntries(requestedEntries, tx);
    await logAudit(
      {
        userId: defined(userId, "session user"),
        username: req.session.username || "unknown",
        companyId,
        action: "delete",
        tableName: "vouchers",
        recordId: voucherId,
        recordIdentifier: lockedRequestedVoucher.voucherNumber,
        changes: {
          ...buildVoucherChangesForDelete(lockedRequestedVoucher, entrySnapshot),
          linkedVoucherIds: { old: linkedVoucherIds, new: null },
        },
      },
      tx
    );

    return {
      replayed: false,
      requestedVoucher: lockedRequestedVoucher,
      requestedEntries,
      linkedVoucherIds,
    };
  });
}
