import { createHash } from "node:crypto";
import type { Request } from "express";
import type { z } from "zod";
import type { createStockTransferInput } from "./createSchemas";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { HttpError } from "../../lib/httpError";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { toMoney } from "../../lib/money";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { normalizeStockTransferCharges } from "../../services/inventory/stockTransferChargePosting";

type CreateStockTransferBody = z.infer<typeof createStockTransferInput.body>;

function chargedSourceLines(input: CreateStockTransferBody) {
  const destinationId = Number(input.destinationLocationId);
  const sourceLines = (input.items ?? [])
    .map((row) => ({
      stockItemId: Number(row.stockItemId),
      sourceLocationId: Number(row.sourceLocationId || input.sourceLocationId),
      quantity: toMoney(row.quantity).toFixed(),
    }))
    .sort((a, b) => a.sourceLocationId - b.sourceLocationId || a.stockItemId - b.stockItemId);
  const invalidLine = (row: (typeof sourceLines)[number]) =>
    !toMoney(row.quantity).gt(0) || toMoney(row.quantity).decimalPlaces() > 3 || row.sourceLocationId === destinationId;
  const unique = new Set(sourceLines.map((row) => `${row.sourceLocationId}:${row.stockItemId}`)).size;
  if (!sourceLines.length || sourceLines.some(invalidLine) || unique !== sourceLines.length) {
    throw new HttpError(400, "Use one positive bale quantity for each source and item, at a different destination.");
  }
  return sourceLines;
}

export async function readAuthorizedStockTransferCharges(req: Request, companyId: number) {
  const input = req.body as CreateStockTransferBody;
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
  const sourceLines = chargedSourceLines(input);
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
