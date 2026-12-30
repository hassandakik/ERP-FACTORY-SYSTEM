import { syncAngola } from "./syncAngola";
import { auditItemUpdate } from "./purchaseOrderItemAudit";
import type { Request } from "express";
import { eq, and } from "drizzle-orm";

import { containers, containerCharges, vouchers, voucherEntries } from "@shared/schema";

import { db } from "../../db";
import { storage } from "../../storage";
import { HttpError } from "../../lib/httpHandlers";
import { syncIntercoParentVoucher } from "../../services/containers/containerHelpers";
import { syncPurchaseOrderGitTx } from "../../services/accounting/perpetualInventory/stockReceipts";
import { usdLineAmounts } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../services/factory/factoryVoucherCorrection";
import { runWithVerifiedPoParentScope } from "../../services/security/parentCompanyPostingScope";
import { cents } from "./purchaseOrderItemsUpdateHelpers";
import { purchaseOrderItemsUpdateStep } from "./purchaseOrderItemsUpdateStep";
import { planEditedPurchaseVoucher } from "./editedPurchaseVoucherLines";
import { rewritePurchaseOrderItems } from "./rewritePurchaseOrderItems";
import { defined } from "@shared/defined";
import {
  deleteVoucherEntriesTx,
  updateVoucherEntryTx,
} from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";

type PurchaseOrderRecord = NonNullable<Awaited<ReturnType<typeof storage.getPurchaseOrderById>>>;

/**
 * A line item as the client sends it. Every field is optional and loosely typed
 * because the handler falls back to the stored row whenever one is missing or
 * blank, and accepts both string and number for the numeric fields.
 */
export interface PurchaseOrderItemInput {
  id?: number | string | null;
  stockItemId?: number | string | null;
  itemName?: string | null;
  quantity?: number | string | null;
  rate?: number | string | null;
}

export interface PurchaseOrderItemsUpdateContext {
  id: number;
  existingPO: PurchaseOrderRecord;
}

/**
 * The line-items path of PATCH /api/purchase-orders/:id.
 *
 * The handler has two disjoint shapes: a request carrying `items` rebuilds the
 * line items and reprices the whole purchase order, and a request without them
 * edits charges only. The first is a complete path that ended in its own
 * `return res.json(...)`, so it moves here whole and returns the response body
 * for the route to send.
 *
 * `req` is passed through rather than destructured because the moved code reads
 * a dozen `req.body` charge fields plus `req.session` for the audit row; keeping
 * it means the arithmetic below is unchanged from what the pin was taken over.
 *
 * tests/snapshots/report-characterization.json pins PATCH /api/purchase-orders/:id
 * across the move.
 */
export async function applyPurchaseOrderItemsUpdate(
  req: Request,
  ctx: PurchaseOrderItemsUpdateContext
): Promise<Record<string, unknown>> {
  const poi1 = await purchaseOrderItemsUpdateStep({ ctx, req });

  const { existingPO, id, freight } = poi1;

  // Delete existing line items and create new ones in a transaction.
  // Lock order intentionally matches the offload lifecycle: container -> purchase order.
  // This prevents an offload from materializing inventory between the route pre-check
  // and the line-item rewrite.
  await runWithVerifiedPoParentScope(existingPO.companyId, (linkedParentCompanyId) =>
    db.transaction(async (tx) => {
      const purchaseOrderItemsResult = await rewritePurchaseOrderItems({ poi1, tx, req });
      const { hasRetiredPurchaseVoucher, b1FreightPaidBy, poGrandTotalExact, linkedVoucher, chargesWereEdited } =
        purchaseOrderItemsResult;

      // Update the associated voucher; its freight lines, if any, keep the freight only.
      const angola = existingPO.companyId===13 && existingPO.id===1072 && existingPO.containerId===779;
      if (angola) {
        if (!existingPO.voucherId || hasRetiredPurchaseVoucher || b1FreightPaidBy!=="supplier") throw new HttpError(409,"Keep HMD as freight payer for this migrated sale.");
        await syncAngola(tx,req,existingPO.voucherId,cents(poGrandTotalExact));
      } else if (existingPO.voucherId && !hasRetiredPurchaseVoucher) {
        const poVoucherId = existingPO.voucherId;
        // Phase 22 (C), G4: an audited open-period edit of the posted PO voucher
        // (409 in a closed period: reverse and re-post); every amount column.
        await editPostedFactoryVoucherTx(
          tx,
          {
            companyId: existingPO.companyId,
            voucherIds: [poVoucherId],
            reason: "purchase-order-items-update",
            actor: { userId: req.session.userId, username: req.session.username },
          },
          async () => {
            await resyncEditedPurchaseVoucherTx(tx, poVoucherId, {
              req,
              poi1,
              freightPaidBy: b1FreightPaidBy,
              paysThroughParent: !!linkedParentCompanyId && existingPO.companyId !== linkedParentCompanyId,
            });
          }
        );
      }
      // ── Inter-company sync: only for true subsidiary POs (not same-company).
      // Freight for same-company POs is embedded directly in the PO voucher above.
      {
        const _b1ParentId = linkedParentCompanyId;
        if (!angola && !hasRetiredPurchaseVoucher && _b1ParentId && existingPO.companyId !== _b1ParentId) {
          const { _b1FreightParentAccountId, _b1HasParentFreight, _b1PoNums } = parentPostingDetails(
            req,
            poi1,
            b1FreightPaidBy
          );
          const _b1ContainerRow = existingPO.containerId
            ? (
                await tx
                  .select({ containerNumber: containers.containerNumber })
                  .from(containers)
                  .where(eq(containers.id, existingPO.containerId))
                  .limit(1)
              )[0]
            : undefined;
          const resolveSyncIntercoParentVoucher = () =>
            syncIntercoParentVoucher(
              tx,
              _b1PoNums,
              poGrandTotalExact,
              _b1ContainerRow?.containerNumber,
              _b1HasParentFreight
                ? {
                    freightAmount: freight,
                    freightParentAccountId: defined(_b1FreightParentAccountId, "parent freight account"),
                    subsidiaryCompanyId: existingPO.companyId,
                  }
                : undefined,
              _b1ParentId,
              existingPO.companyId,
              existingPO.supplierId && linkedVoucher?.voucherDate && linkedVoucher?.totalAmount
                ? {
                    purchaseOrderId: id,
                    supplierId: existingPO.supplierId,
                    originalVoucherDate: linkedVoucher.voucherDate,
                    originalVoucherTotal: linkedVoucher.totalAmount,
                  }
                : undefined
            );
          const _b1Sync = await resolveSyncIntercoParentVoucher();
          if (!_b1Sync.found) {
            throw new HttpError(
              409,
              `Intercompany credit not synchronized for container ${_b1ContainerRow?.containerNumber ?? "unknown"} (PO ${existingPO.poNumber}). Parent journal missing; no changes saved.`
            );
          }
        }
      }

      // Sync container_charges table when PO charges are edited
      if (chargesWereEdited && existingPO.containerId) {
        await syncCharges(tx, poi1);
      }
      // Perpetual inventory (wave 8.2): goods in transit follows the edited PO voucher.
      // Do not regenerate GIT from a retired voucher during the reversed-offload
      // editing window; the next offload must post a fresh live accounting source.
      if (!angola && !hasRetiredPurchaseVoucher) {
        await syncPurchaseOrderGitTx(tx, existingPO.companyId, existingPO.id);
      }

      // Wave 7: the audit row commits with the edit (it used to be written after
      // the commit, and its failure was swallowed). The in-transaction
      // inter-company sync above throws on failure, which rolls the whole edit
      // back, so the post-commit "backup" sync on the pool is gone.
      await auditItemUpdate(tx, req, poi1);
    })
  );

  // Get updated PO with items
  const updatedPO = await storage.getPurchaseOrderByIdForCompany(id, existingPO.companyId);
  const lineItems = await storage.getLineItemsByPO(id);
  const supplier = await storage.getSupplierById(existingPO.supplierId);
  const container = await storage.getContainerByIdForCompany(existingPO.containerId, existingPO.companyId);

  // INTERCO-FREIGHT sync removed — freight is now inside the purchase voucher itself.

  return {
    ...updatedPO,
    items: lineItems,
    supplierName: supplier?.legalName || "Unknown Supplier",
    supplierCode: supplier?.code || "",
    containerNumber: container?.containerNumber || "",
  };
}

/** Writes the order's new amounts to its purchase voucher (see editedPurchaseVoucherLines.ts for the shapes). */
async function resyncEditedPurchaseVoucherTx(
  tx: import("../../db").DbTransaction,
  voucherId: number,
  {
    req,
    poi1,
    freightPaidBy,
    paysThroughParent,
  }: {
    req: Request;
    poi1: Awaited<ReturnType<typeof purchaseOrderItemsUpdateStep>>;
    freightPaidBy: string;
    paysThroughParent: boolean;
  }
) {
  const { existingPO, itemsTotal, nonFreightCharges, freight } = poi1;
  const ownAccountId = req.body.freightOwnAccountId ?? existingPO.freightOwnAccountId;
  const parentAccountId = paysThroughParent
    ? null
    : (req.body.freightParentAccountId ?? existingPO.freightParentAccountId);
  const freightAccountId = freightPaidBy === "own" ? ownAccountId : parentAccountId;
  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
  const plan = planEditedPurchaseVoucher(entries, {
    goods: itemsTotal.plus(nonFreightCharges).toDecimalPlaces(2),
    freight: freight.toDecimalPlaces(2),
    freightPaidBy,
    previousFreightAccountIds: [existingPO.freightOwnAccountId, existingPO.freightParentAccountId],
    freightAccountId: freightAccountId ? Number(freightAccountId) : null,
  });
  await tx
    .update(vouchers)
    .set({ totalAmount: cents(plan.total) })
    .where(eq(vouchers.id, voucherId));
  if (plan.deletedIds.length > 0) {
    await deleteVoucherEntriesTx(tx, plan.deletedIds);
  }
  for (const line of plan.updates) {
    await updateVoucherEntryTx(tx, line.id, {
      ...usdLineAmounts(cents(line.debit), cents(line.credit)),
      ...(line.ledgerAccountId ? { ledgerAccountId: line.ledgerAccountId } : {}),
    });
  }
}

async function syncCharges(
  tx: import("../../db").DbTransaction,
  poi1: Awaited<ReturnType<typeof purchaseOrderItemsUpdateStep>>
) {
  const { existingPO, freight, surcharge, fumigation, documentCharges, discount, otherCharges } = poi1;
  const chargeTypeMap = [
    { field: "freight", chargeType: "Freight", amount: freight },
    { field: "surcharge", chargeType: "Surcharge", amount: surcharge },
    { field: "fumigation", chargeType: "Fumigation", amount: fumigation },
    { field: "documentCharges", chargeType: "Document Charges", amount: documentCharges },
    { field: "discount", chargeType: "Discount", amount: discount.negated() }, // Discount stored as negative
    { field: "otherCharges", chargeType: "Other Charges", amount: otherCharges },
  ];

  for (const { chargeType, amount } of chargeTypeMap) {
    // Find existing container charge entry
    const existingCharge = await tx
      .select()
      .from(containerCharges)
      .where(and(eq(containerCharges.containerId, existingPO.containerId), eq(containerCharges.chargeType, chargeType)))
      .limit(1);

    if (amount.isZero()) {
      // Delete entry if charge is 0
      if (existingCharge.length > 0) {
        await tx.delete(containerCharges).where(eq(containerCharges.id, existingCharge[0].id));
      }
    } else {
      // Upsert: update if exists, insert if not
      if (existingCharge.length > 0) {
        await tx
          .update(containerCharges)
          .set({ amount: cents(amount) })
          .where(eq(containerCharges.id, existingCharge[0].id));
      } else {
        await tx.insert(containerCharges).values({
          containerId: existingPO.containerId,
          chargeType,
          amount: cents(amount),
        });
      }
    }
  }
}

function parentPostingDetails(
  req: Request,
  { existingPO, freight }: Awaited<ReturnType<typeof purchaseOrderItemsUpdateStep>>,
  b1FreightPaidBy: Awaited<ReturnType<typeof rewritePurchaseOrderItems>>["b1FreightPaidBy"]
) {
  const _b1FreightParentAccountId: number | null =
    req.body.freightParentAccountId !== undefined
      ? req.body.freightParentAccountId === null
        ? null
        : Number(req.body.freightParentAccountId)
      : (existingPO.freightParentAccountId ?? null);
  const _b1HasParentFreight = b1FreightPaidBy === "parent" && freight.greaterThan(0) && !!_b1FreightParentAccountId;
  const _b1NewPoNum =
    req.body.poNumber && req.body.poNumber !== existingPO.poNumber ? (req.body.poNumber as string) : null;
  const _b1PoNums = _b1NewPoNum ? [existingPO.poNumber, _b1NewPoNum] : existingPO.poNumber;
  return { _b1FreightParentAccountId, _b1HasParentFreight, _b1PoNums };
}
