import type { Express, Request, Response } from "express";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { AccountMigrationConflict } from "../../services/accounting/accountMigration/accountMigrationConflict";
import {
  executeLegacyPoFreightAdjustmentTx,
  previewLegacyPoFreightAdjustmentTx,
} from "../../services/accounting/accountMigration/legacyPoFreightAdjustment";
import {
  executeLegacyFreightAdjustmentInput,
  previewLegacyFreightAdjustmentInput,
} from "./accountMigrationWriteSchemas";
import { failHandover, runHandoverScoped } from "./registerStatementHandoverRoutes";

type Body = { poCompanyId: number; propertiesCompanyId: number; poId: number; freightAfter: string };

function assertPair(body: Body, data: { poCompanyId: number; propertiesId: number }) {
  if (data.poCompanyId !== body.poCompanyId || data.propertiesId !== body.propertiesCompanyId) {
    throw new AccountMigrationConflict("The PO belongs to a different company pair; refresh and retry.");
  }
}

/**
 * Authorized freight edits on protected legacy POs whose parent freight
 * creditor was handed over: posted as a new paired adjustment, never by
 * rewriting the protected purchase voucher.
 */
export function registerLegacyFreightAdjustmentRoutes(app: Express) {
  const pair = (body: Body) => ({ srcCompanyId: body.poCompanyId, destCompanyId: body.propertiesCompanyId });
  app.post(
    "/api/admin/account-migration/legacy-freight-adjustment/preview",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(previewLegacyFreightAdjustmentInput),
    async (req: Request, res: Response) => {
      const body = req.body as Body;
      try {
        const result = await runHandoverScoped(req, pair(body), async (tx) => {
          const preview = await previewLegacyPoFreightAdjustmentTx(tx, body);
          assertPair(body, preview.data);
          return preview;
        });
        return res.json({ digest: result.digest, ...result.data });
      } catch (error) {
        return failHandover(res, error, "statement-handover-preview");
      }
    }
  );
  app.post(
    "/api/admin/account-migration/legacy-freight-adjustment/execute",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(executeLegacyFreightAdjustmentInput),
    async (req: Request, res: Response) => {
      const body = req.body as Body & { expectedDigest: string; reason: string; documentEvidence: string };
      try {
        const result = await runHandoverScoped(req, pair(body), async (tx) => {
          const adjustment = await executeLegacyPoFreightAdjustmentTx(tx, body, {
            userId: String(req.session.userId),
            username: String(req.session.username ?? ""),
          });
          assertPair(body, adjustment);
          return adjustment;
        });
        return res.json(result);
      } catch (error) {
        return failHandover(res, error, "statement-handover-execute");
      }
    }
  );
}
