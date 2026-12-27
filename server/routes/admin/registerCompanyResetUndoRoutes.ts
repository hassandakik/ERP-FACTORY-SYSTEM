// Extracted from ./companySettingsRoutes.ts to keep that module under the source-size cap.

import { logger } from "../../lib/logger";
import type { Express } from "express";

import { requireAuth, requireRole } from "../../auth";

import { auditActor, resetCompanyId, sendResetError } from "./registerCompanySoftResetRoutes";

import { registerCompanyDataResetRoutes } from "./registerCompanyDataResetRoutes";
import { validateRequest } from "../../lib/validateRequest";
import { undoCompanyResetInput } from "./companySettingsWriteSchemas";
import { undoCompanyReset } from "../../services/admin/undoCompanyReset";

export function registerCompanyResetUndoRoutes(app: Express) {
  registerCompanyDataResetRoutes(app);

  // Undo Last Reset - Restore the vouchers the company's last soft reset deleted.
  //
  // Only that reset's vouchers come back: those whose deleted_at is exactly the
  // reset's timestamp (written as one value for the whole reset and recorded in
  // its audit row), further limited to the voucher ids the audit row lists when
  // it lists all of them. Vouchers deleted any other way keep their deletion.
  app.post(
    "/api/admin/undo-company-reset",
    requireAuth,
    requireRole("Owner"),
    validateRequest(undoCompanyResetInput),
    async (req, res) => {
      try {
        const companyId = resetCompanyId(req);

        const restoredCount = await undoCompanyReset({ companyId, auditActor: auditActor(req) });

        logger.info(`Undo reset completed for company ${companyId}: restored ${restoredCount} vouchers`);
        res.json({
          success: true,
          message: `Restored ${restoredCount} vouchers`,
          vouchersRestored: restoredCount,
        });
      } catch (error: unknown) {
        return sendResetError(res, error, "Undo company reset error:");
      }
    }
  );
}
