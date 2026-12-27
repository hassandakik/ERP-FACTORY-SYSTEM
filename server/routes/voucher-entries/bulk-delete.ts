/**
 * voucherEntryRoutes: VoucherBulkDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { recalculateIntercompanyForDate } from "../../services/helpers/intercompanyHelpers";
import { z } from "zod";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { sessionRetirementActor } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { deleteVoucherOfBulk } from "../../services/voucher-entries/bulkVoucherDeletion";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// Ids arrive as numbers or numeric strings; the loop below parses each one.
const bulkDeleteInput = {
  query: emptyQuery,
  body: z.strictObject({
    voucherIds: z.array(z.union([z.number(), z.string()])).min(1, "At least one voucher ID required"),
  }),
} satisfies RequestSchemas;

export function registerVoucherBulkDeleteRoutes(app: Express) {
  // Bulk delete vouchers (Admin only) - uses same deletion logic as single delete
  app.post(
    "/api/vouchers/bulk-delete",
    requireAuth,
    requireRole("Admin"),
    validateRequest(bulkDeleteInput),
    async (req, res) => {
      try {
        const { voucherIds } = validatedInput(req, bulkDeleteInput).body;

        if (!req.session.currentCompanyId) {
          return sendNoCompanySelected(res);
        }

        const currentCompanyId = req.session.currentCompanyId;
        let deletedCount = 0;
        const errors: string[] = [];
        const intercompanyDatesToRecalc = new Set<string>();

        // Process each voucher deletion using the same logic as single delete
        for (const voucherId of voucherIds) {
          const id = parseVoucherId();
          if (isNaN(id)) {
            errors.push(`Invalid voucher ID: ${voucherId}`);
            continue;
          }

          try {
            // Get voucher and verify it belongs to current company
            const voucher = await storage.getVoucherById(id);
            if (!voucher) {
              errors.push(`Voucher ${id} not found`);
              continue;
            }

            if (voucher.companyId !== currentCompanyId) {
              errors.push(`Voucher ${id} does not belong to current company`);
              continue;
            }

            const blockedVoucherReason = voucherMutationBlockReason(voucher);
            if (blockedVoucherReason) {
              errors.push(`Voucher ${id}: ${blockedVoucherReason}`);
              continue;
            }

            const occurredAt = new Date().toISOString();

            await deleteVoucherOfBulk({
              companyId: currentCompanyId,
              voucher,
              occurredAt,
              actor: { userId: req.session.userId, username: req.session.username },
              retirementActor: sessionRetirementActor(req),
            });

            const validateSalesVoucher = () => {
              if (voucher.voucherType === "Sales" && !voucher.optional) {
                intercompanyDatesToRecalc.add(voucher.voucherDate);
              }
            };
            validateSalesVoucher();
            deletedCount++;
          } catch (err: unknown) {
            errors.push(`Failed to delete voucher ${id}: ${getErrorMessage(err)}`);
          }

          function parseVoucherId() {
            return typeof voucherId === "string" ? parseInt(voucherId) : voucherId;
          }
        }

        // Deleted cash sales must leave the intercompany POS mirror; one atomic
        // rebuild per affected date (never throws, logs on failure).
        for (const date of intercompanyDatesToRecalc) {
          await recalculateIntercompanyForDate(currentCompanyId, date);
        }

        sendDeletionResult();

        function sendDeletionResult() {
          res.json({
            message: `Deleted ${deletedCount} voucher(s)`,
            deletedCount,
            errors: errors.length > 0 ? errors : undefined,
          });
        }
      } catch (error: unknown) {
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Fiscal Period Closing
  // Close a fiscal period (Admin/Owner only)
}
