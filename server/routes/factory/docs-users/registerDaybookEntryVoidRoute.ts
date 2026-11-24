// Extracted from ./daybookEditRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { loadVoidableDaybookVoucher } from "./loadVoidableDaybookVoucher";
import {
  isVoucherVoidingRole,
  resolveDaybookVoidTarget,
  voidDaybookVoucherTx,
  type DaybookVoidContext,
} from "./daybookVoucherVoid";

// A negative id is a voucher-backed synthetic row; the handler parses it.
const voidEntryInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerDaybookEntryVoidRoute(app: Express) {
  // DELETE /api/factory/daybook/entry/:id/void — Void a voucher-backed daybook entry
  app.delete(
    "/api/factory/daybook/entry/:id/void",
    requireAuth,
    validateRequest(voidEntryInput),
    async (req: Request, res: Response) => {
      try {
        const session = req.session;
        const companyId = session.factoryCompanyId || session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const role = (session.currentRole || session.role || "").toLowerCase();
        if (!isVoucherVoidingRole(role)) {
          return res.status(403).json({ message: "Only Admin or Owner can void vouchers" });
        }

        const target = await resolveDaybookVoidTarget(req.params.id, companyId);
        if ("status" in target) return res.status(target.status).json({ message: target.message });
        const { voucherId, daybookEntryId } = target;

        const voidableDaybookVoucher = await loadVoidableDaybookVoucher(voucherId, companyId, res, role, req);
        if (voidableDaybookVoucher.done) return voidableDaybookVoucher.value;
        const { voucher } = voidableDaybookVoucher;
        const today = getClientDate(req);

        const voidContext: DaybookVoidContext = { req, companyId, voucherId, daybookEntryId, voucher, today };
        const fxPaymentCancelled = await db.transaction(async (tx) => voidDaybookVoucherTx(tx, voidContext));

        res.json({
          message: fxPaymentCancelled ? "FX payment deleted and EUR restored" : "Voucher voided successfully",
          voucherId,
          fxPaymentCancelled,
        });
      } catch (error: unknown) {
        logger.error("Error voiding voucher:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
