import type { Express } from "express";
import { z } from "zod";
import { buildSplitVoucherSchedule, splitVoucherInputSchema } from "@shared/splitVoucherSchedule";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { errorBody, errorStatus, HttpError } from "../../lib/httpHandlers";
import { getSessionCompanyId, getSessionUserId } from "../../lib/requestContext";
import { emptyQuery, validateRequest, validatedInput } from "../../lib/validateRequest";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { pcLocalReadOnly } from "../../offline/pcLocal/localReadOnlyGuard";
import {
  cancelSplitVoucherPlan,
  createSplitVoucherPlan,
} from "../../services/accounting/split-vouchers/splitVoucherPlans";

import { loadSplitWorkspace } from "../../services/accounting/split-vouchers/splitVoucherWorkspace";

const companyInput = { query: z.strictObject({ companyId: z.coerce.number().int().positive() }) };
const createInput = {
  query: emptyQuery,
  body: splitVoucherInputSchema.superRefine((input, ctx) => {
    try {
      buildSplitVoucherSchedule(input);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error instanceof Error ? error.message : "Invalid schedule",
      });
    }
  }),
};
const cancelInput = {
  query: emptyQuery,
  body: z.strictObject({ companyId: z.number().int().positive(), id: z.number().int().positive() }),
};

function assertCloudCompany(requestCompanyId: number, companyId: number) {
  if (requestCompanyId !== companyId) throw new HttpError(403, "The active company changed");
  if (isPhase9LanPrimary() || pcLocalEntryMode() || pcLocalReadOnly())
    throw new HttpError(409, "Manage split vouchers on the connected cloud system");
}

export function registerSplitVoucherRoutes(app: Express) {
  app.get(
    "/api/split-voucher-plans",
    requireAuth,
    requireRole("Admin", "Developer"),
    requireNonPOS,
    validateRequest(companyInput),
    async (req, res) => {
      try {
        const companyId = getSessionCompanyId(req);
        assertCloudCompany(validatedInput(req, companyInput).query.companyId, companyId);
        res.json(await loadSplitWorkspace(companyId));
      } catch (error) {
        res.status(errorStatus(error)).json(errorBody(error));
      }
    }
  );
  app.post(
    "/api/split-voucher-plans",
    requireAuth,
    requireRole("Admin", "Developer"),
    requireNonPOS,
    validateRequest(createInput),
    async (req, res) => {
      try {
        const input = validatedInput(req, createInput).body;
        assertCloudCompany(input.companyId, getSessionCompanyId(req));
        res.json(await createSplitVoucherPlan(input, getSessionUserId(req)));
      } catch (error) {
        res.status(errorStatus(error)).json(errorBody(error));
      }
    }
  );
  app.post(
    "/api/split-voucher-plans/cancel",
    requireAuth,
    requireRole("Admin", "Developer"),
    requireNonPOS,
    validateRequest(cancelInput),
    async (req, res) => {
      try {
        const { companyId, id } = validatedInput(req, cancelInput).body;
        assertCloudCompany(companyId, getSessionCompanyId(req));
        res.json(await cancelSplitVoucherPlan(companyId, id, getSessionUserId(req)));
      } catch (error) {
        res.status(errorStatus(error)).json(errorBody(error));
      }
    }
  );
}
