// Extracted from ./voucherPurchaseUpdateRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { getErrorMessage, errorStatus, HttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { updatePurchaseVoucherTx } from "../../services/accounting/purchaseVoucherEdit";
import { capturePcPurchaseEditTx, pcPurchaseEditSnapshotTx } from "../../services/vouchers/purchasePcCapture";
import { requireAuth, requireNonPOS } from "../../auth";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { optionalNumeric, optionalText } from "./voucherWriteInputSchemas";

export { parseItemAmounts } from "../../services/accounting/purchaseVoucherEdit";

const updatePurchaseInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    voucherDate: optionalText,
    description: optionalText,
    items: z
      .array(
        z.strictObject({
          stockItemId: optionalNumeric,
          itemName: optionalText,
          quantity: optionalNumeric,
          rate: optionalNumeric,
        })
      )
      .optional(),
    expectedVersion: z.string().optional(),
  }),
} satisfies RequestSchemas;

/** Why this role may not edit the voucher, or null when it may. */
function purchaseEditorRefusal(userRole: string | null | undefined, voucherDate: string): string | null {
  if (!userRole) return "User role not found";
  if (hasRolePermission(userRole, "company.privileged")) return null;
  if (!hasRolePermission(userRole, "company.manager")) return "Insufficient permissions to edit vouchers";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const existingDate = new Date(voucherDate);
  existingDate.setHours(0, 0, 0, 0);
  return existingDate.getTime() === today.getTime() ? null : "Managers can only edit today's vouchers";
}

export function registerVoucherPurchaseEditRoutes(app: Express) {
  app.patch(
    "/api/vouchers/:id/purchase",
    requireAuth,
    requireNonPOS,
    validateRequest(updatePurchaseInput),
    async (req, res) => {
      try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) return res.status(400).json({ message: "Invalid voucher ID" });
        const { voucherDate, description, items } = req.body;
        if (!items || !Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "At least one item is required" });
        }
        const existingVoucher = await storage.getVoucherById(id);
        if (!existingVoucher) return res.status(404).json({ message: "Voucher not found" });
        if (existingVoucher.voucherType !== "Purchase") {
          return res.status(400).json({ message: "This endpoint only updates Purchase vouchers" });
        }
        if (existingVoucher.companyId !== req.session.currentCompanyId) {
          return res.status(403).json({ message: "Access denied: Voucher belongs to a different company" });
        }
        const blockedVoucherReason = voucherMutationBlockReason(existingVoucher);
        if (blockedVoucherReason) {
          return res.status(403).json({ message: blockedVoucherReason });
        }
        const editorRefusal = purchaseEditorRefusal(req.session.currentRole, existingVoucher.voucherDate);
        if (editorRefusal) return res.status(403).json({ message: editorRefusal });

        const actor = { userId: req.session.userId, username: req.session.username };
        const updated = await db.transaction(async (tx) => {
          // A PC in entry mode records the edit for the cloud with the voucher and
          // its purchase order as it saw them before (Phase D1b); elsewhere this does nothing.
          const beforeSha256 = await pcPurchaseEditSnapshotTx(tx, existingVoucher.companyId, id);
          const rows = await updatePurchaseVoucherTx(tx, {
            voucherId: id,
            existingVoucher,
            voucherDate,
            description,
            items,
            actor,
            versionCheck: {
              expectedVersion: expectedVoucherVersion(req.body),
              route: "PATCH /api/vouchers/:id/purchase",
            },
          });
          await capturePcPurchaseEditTx(tx, {
            companyId: existingVoucher.companyId,
            voucherId: id,
            beforeSha256,
            body: { voucherDate, description, items },
            actor: { userId: String(req.session.userId), username: req.session.username || "unknown" },
          });
          return rows;
        });
        res.json(updated[0]);
      } catch (error: unknown) {
        if (sendVoucherCorrectionRefusal(res, error)) return;
        const status = error instanceof HttpError ? error.statusCode : errorStatus(error);
        res.status(status).json({ message: getErrorMessage(error) });
      }
    }
  );
}
