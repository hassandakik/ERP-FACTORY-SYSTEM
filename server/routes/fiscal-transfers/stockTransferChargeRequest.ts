import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { Request } from "express";
import type { z } from "zod";
import type { createStockTransferInput } from "./createSchemas";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isTransferBaleUnit } from "@shared/stockTransferBaleUnit";
import { stockItems, stockTransferItems, stockTransferVouchers } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { toMoney } from "../../lib/money";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  chargeJournalLines,
  normalizeStockTransferCharges,
  postStockTransferChargesTx,
} from "../../services/inventory/stockTransferChargePosting";
import {
  stockChargeState,
  writeChargeLifecycleState,
} from "../../services/inventory/stockTransferChargeLifecycleState";
import type { createStockTransferTx } from "../../services/inventory/createStockTransfer";

export async function readAuthorizedStockTransferCharges(req: Request, companyId: number) {
  const input = req.body as z.infer<typeof createStockTransferInput.body>;
  const charges = input?.charges;
  if (!charges) return null;
  if (req.path !== "/api/stock-transfer-orders" || input.voucherId || isPhase9LanPrimary()) {
    throw new HttpError(400, "Charges are only supported on online Stock Transfer Orders.");
  }
  const actor = await requireChargedStockTransferActor(req, companyId);
  if (typeof input.clientRequestId !== "string" || !input.clientRequestId.trim()) {
    throw new HttpError(400, "A request ID is required when posting stock transfer charges.");
  }
  const normalizedCharges = normalizeStockTransferCharges(charges);
  const items = input.items ?? [];
  const sourceLines = items
    .map((row) => ({
      stockItemId: Number(row.stockItemId),
      sourceLocationId: Number(row.sourceLocationId || input.sourceLocationId),
      quantity: toMoney(row.quantity).toFixed(),
    }))
    .sort((a, b) => a.sourceLocationId - b.sourceLocationId || a.stockItemId - b.stockItemId);
  if (
    !sourceLines.length ||
    sourceLines.some(
      (row) =>
        !toMoney(row.quantity).gt(0) ||
        toMoney(row.quantity).decimalPlaces() > 3 ||
        row.sourceLocationId === Number(input.destinationLocationId)
    ) ||
    new Set(sourceLines.map((row) => `${row.sourceLocationId}:${row.stockItemId}`)).size !== sourceLines.length
  ) {
    throw new HttpError(400, "Use one positive bale quantity for each source and item, at a different destination.");
  }
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        destinationLocationId: Number(input.destinationLocationId),
        voucherDate: input.voucherDate ?? null,
        sourceLines,
        charges: normalizedCharges,
        draft: input.optional === true,
      })
    )
    .digest("hex");
  return { actor, charges: normalizedCharges, fingerprint, sourceLines, draft: input.optional === true };
}

export async function requireChargedStockTransferActor(req: Request, companyId: number) {
  const actor = await getActiveCompanyPermissionContext(req);
  if (
    actor.companyId !== companyId ||
    !hasRolePermission(actor.role, "company.privileged") ||
    !(await hasCompanyFeaturePermissions(req, ["mod_accounting", "act_create_voucher", "mod_inventory"]))
  ) {
    throw new HttpError(
      403,
      "Posting stock transfer charges requires inventory and accounting authority in the active company."
    );
  }
  return actor;
}

type AuthorizedCharges = NonNullable<Awaited<ReturnType<typeof readAuthorizedStockTransferCharges>>>;

export async function assertChargedTransferBalesTx(tx: DbTransaction, companyId: number, data: AuthorizedCharges) {
  const itemIds = [...new Set(data.sourceLines.map((item) => item.stockItemId))];
  const rows = await tx
    .select({ uom: stockItems.uom })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)))
    .for("share");
  if (rows.length !== itemIds.length || rows.some((row) => !row.uom || !isTransferBaleUnit(row.uom))) {
    throw new HttpError(400, "Additional charges may only be allocated across bales.");
  }
}

export async function applyChargedTransferPostingTx(
  tx: DbTransaction,
  created: Awaited<ReturnType<typeof createStockTransferTx>>,
  data: AuthorizedCharges | null,
  date: string,
  locationId: number
) {
  if (created.replayed) {
    const stored = created.transfer.chargePosting as { fingerprint?: string } | null;
    const lifecycle = stockChargeState(created.transfer.chargeLifecycle);
    if ((stored?.fingerprint ?? lifecycle?.createFingerprint ?? null) !== (data?.fingerprint ?? null)) {
      throw new HttpError(409, "This transfer request ID was already used for different charge details.");
    }
    return created;
  }
  if (!data) return created;
  if (data.draft) {
    await chargeJournalLines(tx, data.actor.companyId, data.charges);
    const state = { status: "draft" as const, revision: 1, charges: data.charges, createFingerprint: data.fingerprint };
    await writeChargeLifecycleState(
      tx,
      data.actor.companyId,
      created.transfer.id,
      data.actor.userId,
      "save-draft",
      state
    );
    return { ...created, transfer: { ...created.transfer, chargeLifecycle: state } };
  }

  const lines = await tx
    .select()
    .from(stockTransferItems)
    .where(eq(stockTransferItems.transferId, created.transfer.id));
  const items = lines.map((line) => {
    if (line.sourceLocationId == null || line.valueMoved == null) {
      throw new HttpError(409, "The exact source value for a transfer line was not recorded.");
    }
    return {
      stockItemId: line.stockItemId,
      sourceLocationId: line.sourceLocationId,
      quantity: line.quantity,
      valueMoved: line.valueMoved,
    };
  });
  const transfer = await postStockTransferChargesTx(tx, {
    companyId: data.actor.companyId,
    transferId: created.transfer.id,
    transferVoucherNumber: created.newVoucher.voucherNumber,
    date,
    locationId,
    actorUserId: data.actor.userId,
    charges: data.charges,
    fingerprint: data.fingerprint,
    items,
  });
  return { ...created, transfer, transferItems: lines };
}

/** Do not include charge accounts and amounts in an ordinary transfer response. */
export function publicStockTransferCreateHeader(transfer: typeof stockTransferVouchers.$inferSelect) {
  const { chargePosting: _privateDetails, chargeLifecycle, ...header } = transfer;
  const state = stockChargeState(chargeLifecycle);
  return { ...header, chargeLifecycleStatus: state?.status ?? null };
}
