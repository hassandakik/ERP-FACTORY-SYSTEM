/**
 * workerStatementRoutes: OrphanedVoucherRepair endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";

import { getFactoryCompanyId } from "./_helpers";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { retireOrphanedPayrollVouchers } from "../../../services/payroll/orphanedPayrollVouchers";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// The client sends {}; the handler also reads an optional body companyId.
const repairOrphanedVouchersInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ companyId: z.union([z.number(), z.string()]).optional() })]),
} satisfies RequestSchemas;

export function registerOrphanedVoucherRepairRoutes(app: Express) {
  // POST /api/factory/repair-orphaned-vouchers
  // Finds and deletes vouchers that were created for payroll/advance events that have
  // since been undone or deleted, leaving stale ledger entries (wrong cash balance etc).
  app.post(
    "/api/factory/repair-orphaned-vouchers",
    requireAuth,
    validateRequest(repairOrphanedVouchersInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (!isPrivilegedRole(currentRole ?? "")) {
          return res.status(403).json({ message: "Only Admin, Owner, or Developer can run ledger repair" });
        }
        const companyId = req.body.companyId || getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { deletedPayrollVouchers, deletedAdvanceVouchers } = await retireOrphanedPayrollVouchers(
          companyId,
          sessionRetirementActor(req)
        );

        res.json({
          message: "Ledger repair complete",
          deletedPayrollVouchers,
          deletedAdvanceVouchers,
          total: deletedPayrollVouchers + deletedAdvanceVouchers,
        });
      } catch (error: unknown) {
        logger.error("Repair orphaned vouchers error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
