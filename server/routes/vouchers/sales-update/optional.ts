import { RequestRefusal } from "../../../lib/requestRefusal";
import type { Request as HttpRequest } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
/**
 * voucherSalesUpdateRoutes: VoucherOptionalUpdate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { requireAuth, requireNonPOS } from "../../../auth";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import {
  assertNotIntercompanyTransferLeg,
  sendIntercompanyTransferLegRefusal,
} from "../../../services/accounting/intercompanyTransferLegGuard";
import { sendBaleMirrorMovementRefusal } from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import { sendVoucherCorrectionRefusal } from "../../../services/accounting/voucherCorrection";
import { setVoucherOptionalTx } from "../../../services/vouchers/sales-update/setVoucherOptionalTx";
import { replacementErrorStatus } from "../../../services/accounting/voucher/voucherEntryReplacement";

const toggleOptionalInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ optional: z.boolean() }),
} satisfies RequestSchemas;

export function registerVoucherOptionalUpdateRoutes(app: Express) {
  // Toggle optional status for a voucher
  app.patch(
    "/api/vouchers/:id/optional",
    requireAuth,
    requireNonPOS,
    validateRequest(toggleOptionalInput),
    async (req, res) => {
      try {
        const { id, optional, existingVoucher } = await validateOptionalVoucherChange(req);

        // The lock and fresh optional flag are read inside the transaction.
        await db.transaction((tx) =>
          setVoucherOptionalTx(tx, {
            voucherId: id,
            companyId: existingVoucher.companyId,
            optional,
            actor: { userId: req.session.userId, username: req.session.username },
          })
        );

        // Fetch updated voucher outside transaction
        const updated = await storage.getVoucherById(id);
        res.json(updated);
      } catch (error: unknown) {
        return sendOptionalChangeError(res, error);
      }
    }
  );
}

async function validateOptionalVoucherChange(req: HttpRequest) {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    throw new RequestRefusal(400, { message: "Invalid voucher ID" });
  }

  const { optional } = req.body;
  if (typeof optional !== "boolean") {
    throw new RequestRefusal(400, { message: "Optional must be a boolean value" });
  }

  // Get the existing voucher to check company and permissions
  const existingVoucher = await storage.getVoucherById(id);
  if (!existingVoucher) {
    throw new RequestRefusal(404, { message: "Voucher not found" });
  }

  // Verify voucher belongs to current company
  if (existingVoucher.companyId !== req.session.currentCompanyId) {
    throw new RequestRefusal(403, {
      message: "Access denied: Voucher belongs to a different company",
    });
  }

  const blockedVoucherReason = voucherMutationBlockReason(existingVoucher);
  if (blockedVoucherReason) {
    throw new RequestRefusal(403, { message: blockedVoucherReason });
  }

  // Only Admin and Owner can toggle optional status
  const userRole = req.session.currentRole;
  if (!hasRolePermission(userRole, "company.privileged")) {
    throw new RequestRefusal(403, {
      message: "Only Admin and Owner can toggle optional status",
    });
  }

  // Phase 19 C (MC-2): suspending or activating one leg of an intercompany
  // transfer would post or unpost one company's side only (409).
  if (existingVoucher.optional !== optional) {
    await assertNotIntercompanyTransferLeg(id);
  }
  return { id, optional, existingVoucher };
}

function sendOptionalChangeError(res: import("express").Response, error: unknown) {
  if (error instanceof RequestRefusal) return res.status(error.status).json(error.body);
  if (sendIntercompanyTransferLegRefusal(res, error)) return;
  if (sendBaleMirrorMovementRefusal(res, error)) return;
  if (sendVoucherCorrectionRefusal(res, error)) return;
  // The in-transaction line check (assertStoredVoucherLinesValidTx) throws a
  // PostingValidationError; the rolled-back transaction changed nothing, so
  // it is the caller's 400, not a 500.
  const replacementStatus = replacementErrorStatus(error);
  if (replacementStatus) {
    return res.status(replacementStatus).json({ message: getErrorMessage(error) });
  }
  if ((error as { name?: string }).name === "ValidationError") {
    return res.status(400).json({ message: getErrorMessage(error) });
  }
  res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
}
