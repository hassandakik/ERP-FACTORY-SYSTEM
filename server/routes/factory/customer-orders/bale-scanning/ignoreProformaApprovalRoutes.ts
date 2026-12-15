import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth } from "../../../../auth";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { parseId } from "../../../../lib/parseId";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import {
  ignoreProformaApprovalState,
  requestIgnoreProforma,
  reviewIgnoreProforma,
} from "../../../../services/factory/ignoreProformaApproval";

const approvalInput = {
  params: idParams,
  query: emptyQuery,
  body: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("request") }),
    z.strictObject({ action: z.literal("approve"), requestId: z.number().int().positive() }),
    z.strictObject({ action: z.literal("reject"), requestId: z.number().int().positive() }),
  ]),
} satisfies RequestSchemas;

function requestScope(req: Request, res: Response) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  const userId = req.session.userId;
  const orderId = parseId(req.params.id);
  if (!companyId || !userId || orderId === null) {
    res.status(400).json({ message: "Invalid loading or company" });
    return null;
  }
  return { companyId, userId, orderId };
}

export function registerIgnoreProformaApprovalRoutes(app: Express) {
  app.get("/api/factory/customer-orders/:id/ignore-proforma", requireAuth, async (req, res) => {
    try {
      const scope = requestScope(req, res);
      if (!scope) return;
      const state = await ignoreProformaApprovalState(scope);
      if (!state) return res.status(404).json({ message: "Loading not available" });
      res.setHeader("Cache-Control", "no-store");
      return res.json(state);
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
  app.post(
    "/api/factory/customer-orders/:id/ignore-proforma",
    requireAuth,
    validateRequest(approvalInput),
    async (req, res) => {
      try {
        const scope = requestScope(req, res);
        if (!scope) return;
        const { body } = validatedInput(req, approvalInput);
        const status =
          body.action === "request"
            ? await requestIgnoreProforma(scope)
            : await reviewIgnoreProforma(scope, body.requestId, body.action);
        if (status === "forbidden")
          return res
            .status(403)
            .json({ message: "Only Factory Admins and Owners can approve or reject Ignore Proforma requests" });
        if (status === "unavailable") return res.status(404).json({ message: "Loading not available" });
        if (status === "not_pending") return res.status(409).json({ message: "This request is no longer pending" });
        if (status === "no_approver")
          return res
            .status(409)
            .json({ message: "No active Factory Admin or Owner is available to approve this request" });
        return res.json({ status });
      } catch (error: unknown) {
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
