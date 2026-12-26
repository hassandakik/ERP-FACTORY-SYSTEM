// Extracted from ./sync-voucher.ts
import type { Request, Response } from "express";
import { emptyBody, emptyQuery, idParams, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { containers, purchaseOrders } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { syncPurchaseOrderGitTx } from "../../../services/accounting/perpetualInventory/stockReceipts";
import {
  assertLegacyPurchasingRepairAllowed,
  PropertiesPurchasingRequired,
} from "../../../services/intercompany/propertiesPurchasingPolicy";
import { sendVoucherCorrectionRefusal } from "../../../services/factory/factoryVoucherCorrection";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export const syncVoucherInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/**
 * Sync purchase voucher amounts for a container's POs (fixes cases where voucher
 * was created before line items were imported, resulting in $0 amounts):
 * the company's container, its POs and the parent company.
 */
export async function syncVoucherStep1(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const { id } = validatedInput(req, syncVoucherInput).params;

  const [container] = await db
    .select({ id: containers.id, containerNumber: containers.containerNumber, companyId: containers.companyId })
    .from(containers)
    .where(and(eq(containers.id, id), eq(containers.companyId, companyId)))
    .limit(1);
  if (!container) return { done: true as const, value: res.status(404).json({ message: "Container not found" }) };

  const pos = await db.select().from(purchaseOrders).where(eq(purchaseOrders.containerId, id));

  await assertLegacyPurchasingRepairAllowed([companyId, ...pos.map((p) => p.companyId)]);
  const parentCompanyId = await storage.getParentCompanyId();
  if (parentCompanyId) await assertLegacyPurchasingRepairAllowed([parentCompanyId]);
  const skipped: string[] = [];
  const errors: string[] = [];
  return { done: false as const, companyId, container, pos, parentCompanyId, skipped, errors };
}

/** Goods in transit follows the synced PO vouchers; then the response. */
export async function finishSyncVoucher(
  res: Response,
  {
    companyId,
    pos,
    updatedLocalVouchers,
    updatedParentVouchers,
    skipped,
    errors,
  }: {
    companyId: number;
    pos: (typeof purchaseOrders.$inferSelect)[];
    updatedLocalVouchers: number;
    updatedParentVouchers: number;
    skipped: string[];
    errors: string[];
  }
) {
  // Perpetual inventory (wave 8.2): goods in transit follows the synced PO vouchers.
  await db.transaction(async (tx) => {
    for (const po of pos) await syncPurchaseOrderGitTx(tx, companyId, po.id);
  });

  res.json({
    message: `Synced ${updatedLocalVouchers} local voucher(s) and ${updatedParentVouchers} parent JV(s)`,
    updatedVouchers: updatedLocalVouchers + updatedParentVouchers,
    updatedLocalVouchers,
    updatedParentVouchers,
    skipped,
    errors,
  });
}

/** The failure path: a voucher-correction refusal, else 500. */
export function failSyncVoucher(res: Response, error: unknown) {
  if (error instanceof PropertiesPurchasingRequired)
    return res.status(409).json({ code: error.code, message: error.message });
  if (sendVoucherCorrectionRefusal(res, error)) return;
  sendHttpError(res, error);
}
