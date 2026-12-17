import type { Express, Request } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import {
  applyBulkCorrection,
  previewBulkCorrection,
  BulkCorrectionError,
} from "../../services/inventory/bulkStockCorrection";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { getSessionUserId } from "../../lib/requestContext";

const id = z.number().int().positive();
const qty = z
  .number()
  .positive()
  .max(999999999999)
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  });
const label = z.string().trim().min(1).max(250);
const previewInput = {
  query: emptyQuery,
  body: z.strictObject({
    companyId: id,
    rows: z
      .array(z.strictObject({ date, location: label, name: label, produced: qty }))
      .min(1)
      .max(500),
  }),
} satisfies RequestSchemas;
const applyInput = {
  query: emptyQuery,
  body: z.strictObject({
    companyId: id,
    reason: z.string().trim().min(3).max(500),
    confirm: z.literal(true),
    selections: z
      .array(z.strictObject({ voucherId: id, lineId: id, token: z.string().regex(/^[a-f0-9]{64}$/), remove: qty }))
      .min(1)
      .max(500),
  }),
} satisfies RequestSchemas;

function checkCompany(req: Request, companyId: number) {
  if (req.session.currentCompanyId !== companyId || !req.session.userId)
    throw new BulkCorrectionError("Company or session changed. Select the company and preview again.");
}

export function registerBulkStockCorrectionRoutes(app: Express) {
  const guards = [requireAuth, requireRole("Admin", "Developer")] as const;
  app.post(
    "/api/stock-adjustments/bulk-correction/preview",
    ...guards,
    validateRequest(previewInput),
    async (req, res) => {
      try {
        const { body } = validatedInput(req, previewInput);
        checkCompany(req, body.companyId);
        res.json({ rows: await previewBulkCorrection(body.companyId, body.rows) });
      } catch (error) {
        res
          .status(error instanceof BulkCorrectionError ? 409 : errorStatus(error))
          .json({ message: getErrorMessage(error) });
      }
    }
  );
  app.post("/api/stock-adjustments/bulk-correction/apply", ...guards, validateRequest(applyInput), async (req, res) => {
    try {
      const { body } = validatedInput(req, applyInput);
      checkCompany(req, body.companyId);
      const result = await applyBulkCorrection(body.companyId, body.selections, body.reason, {
        userId: getSessionUserId(req),
        username: req.session.username || "unknown",
      });
      for (const voucherId of new Set(body.selections.map((s) => s.voucherId))) {
        notifyErpCommitted(
          "ERP_STOCK_ADJUSTMENT_UPDATED",
          body.companyId,
          "voucher",
          voucherId,
          req.session.userId,
          String(voucherId),
          "Bulk stock correction"
        );
      }
      res.json(result);
    } catch (error) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      res
        .status(error instanceof BulkCorrectionError ? 409 : errorStatus(error))
        .json({ message: getErrorMessage(error) });
    }
  });
}
