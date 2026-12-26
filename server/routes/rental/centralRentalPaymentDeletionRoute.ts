import type { Express, Request, Response } from "express";
import { RentalAutoTransferScopeError } from "../../services/rental/autoTransferScope";
import { requireAuth } from "../../auth";
import { requireRentalDeletePermission } from "./rentalRoutePermissions";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { deleteRentalPaymentGroup, type RentalModule } from "../../services/rental/rentalPaymentDeletionService";
import { getCompanyId } from "./shared";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { deletePaymentInput } from "./rentalWriteRouteSchemas";
import { sessionRetirementActor } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerCentralRentalPaymentDeletionRoute(app: Express, module: RentalModule, urlPrefix: string): void {
  app.delete(
    `${urlPrefix}/payments/:id`,
    requireAuth,
    requireRentalDeletePermission,
    validateRequest(deletePaymentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = Number(getCompanyId(req));
        if (!Number.isInteger(companyId) || companyId <= 0) {
          return sendNoCompanySelected(res);
        }

        const paymentId = validatedInput(req, deletePaymentInput).params.id;

        const result = await deleteRentalPaymentGroup({
          companyId,
          module,
          paymentId,
          actor: sessionRetirementActor(req),
        });
        if (!result.found) return res.status(404).json({ message: "Payment not found" });

        return res.json({
          ok: true,
          deletedCount: result.deletedCount,
          paymentGroupId: result.paymentGroupId,
        });
      } catch (error: unknown) {
        if (error instanceof RentalAutoTransferScopeError) {
          return res.status(error.status).json({ message: error.message });
        }
        if ((error as { status?: number }).status === 409)
          return res.status(409).json({ message: getErrorMessage(error) });
        logger.error(`[${module}/rental] atomic delete-payment failed`, { error });
        return sendHttpError(res, error);
      }
    }
  );
}
