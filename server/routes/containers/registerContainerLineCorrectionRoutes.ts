import type { Express, Request, Response } from "express";
import { z } from "zod";
import { runSourceCorrection } from "../../services/accounting/managementSourceRevisions";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { getErrorMessage } from "../../lib/httpHandlers";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import {
  correctClosedContainerLineTx,
  readContainerLineCorrectionOptions,
} from "../../services/containers/closedContainerLineCorrection";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const readInput = { params: idParams, query: emptyQuery } satisfies RequestSchemas;
const correctInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    newRate: z.string(),
    expectedRevision: z.number().int().nonnegative(),
    reason: z.string().trim().min(3).max(1000),
    allocations: z
      .array(
        z.strictObject({
          stockItemId: z.number().int().positive(),
          locationId: z.number().int().positive(),
          quantity: z.string(),
        })
      )
      .max(10000),
  }),
} satisfies RequestSchemas;

function sendError(res: Response, error: unknown) {
  if (sendVoucherCorrectionRefusal(res, error)) return;
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  res.status(typeof status === "number" ? status : 500).json({ message: getErrorMessage(error) });
}

/** Dated purchase-price corrections for PO lines of closed-period containers. */
export function registerContainerLineCorrectionRoutes(app: Express) {
  app.get(
    "/api/purchase-orders/:id/management-line-corrections",
    requireAuth,
    requireNonPOS,
    validateRequest(readInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        res.json(await readContainerLineCorrectionOptions(companyId, validatedInput(req, readInput).params.id));
      } catch (error) {
        sendError(res, error);
      }
    }
  );
  app.post(
    "/api/purchase-order-lines/:id/management-correction",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    validateRequest(correctInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body } = validatedInput(req, correctInput);
        const access = await getActiveCompanyPermissionContext(req);
        const actor = { userId: access.userId, username: req.session.username || "unknown", role: access.role };
        res.json(
          await runSourceCorrection((tx) =>
            correctClosedContainerLineTx(tx, { ...body, companyId, poLineId: params.id, actor })
          )
        );
      } catch (error) {
        sendError(res, error);
      }
    }
  );
}
