import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { z } from "zod";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { getClientDate } from "../../lib/dateUtils";
import { HttpError } from "../../lib/httpError";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import {
  changeStockTransferChargeLifecycle,
  readStockTransferChargeLifecycle,
} from "../../services/inventory/stock-transfer-charges/chargeLifecyclePersistence";
import { requireChargedStockTransferActor } from "./stockTransferChargeRequest";
import type { createStockTransferInput } from "./createSchemas";

export async function handleChargeLifecycleRequest(req: Request, res: Response, companyId: number | undefined) {
  const input = req.body as z.infer<typeof createStockTransferInput.body>;
  const operation = input.chargeLifecycle;
  if (!operation) return false;
  if (
    !companyId ||
    req.path !== "/api/stock-transfer-orders" ||
    isPhase9LanPrimary() ||
    Object.keys(input).some((key) => key !== "chargeLifecycle")
  ) {
    throw new HttpError(400, "Use the online Stock Transfer Order charge action without unrelated fields.");
  }
  const actor = await requireChargedStockTransferActor(req, companyId);
  const date = getClientDate(req);
  const digest = createHash("sha256").update(JSON.stringify(operation)).digest("hex");
  const result = await changeStockTransferChargeLifecycle({
    ...operation,
    companyId,
    userId: actor.userId,
    date,
    digest,
  });
  res.json(result);
  return true;
}

/** Called only after the normal detail route has verified the voucher belongs to this company. */
export async function readChargeLifecycleDetail(
  req: Request,
  transferId: number,
  vouchedId: number,
  role: string,
  userId: string
) {
  const state = await readStockTransferChargeLifecycle(transferId, vouchedId);
  if (!state) return {};
  const common = { chargeLifecycleStatus: state.status };
  if (
    req.query.chargeDetails !== "1" ||
    !hasRolePermission(role, "company.privileged") ||
    !(await hasCompanyFeaturePermissions(req, ["mod_accounting", "act_create_voucher", "mod_inventory"]))
  )
    return common;
  const hidden = await loadErpReportHiddenFields(userId);
  if (hidden.includes("stock_rates") || hidden.includes("voucher_amounts")) return common;
  return {
    ...common,
    chargeRevision: state.revision,
    charges: state.charges,
    lastChargeJournalId: state.lastJournalId,
  };
}
