// Extracted from ./repayment-audit.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and } from "drizzle-orm";
import { ledgerAccounts } from "@shared/schema";
import { getFactoryCompanyId } from "./_helpers";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { findOrCreateSalaryPayableAccount } from "../../../services/payroll/advanceRepaymentAccounts";
import { postMissingSalaryRepaymentVouchers } from "../../../services/payroll/salaryAdvanceRepayments";

// The handler parses the account with parseInt and answers its own 400s.
const postRepaymentVouchersInput = {
  query: emptyQuery,
  body: z.strictObject({
    // Read before the session company (no client sends it).
    companyId: z.union([z.number(), z.string()]).optional(),
    cashAccountId: z.union([z.number(), z.string()]).nullable().optional(),
    repaymentDate: z.string().nullable().optional(),
    // Request identity: the client fetch guard adds it and operationalVoucherRequestBoundary claims it.
    clientRequestId: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function registerAdvanceRepaymentVoucherRoutes(app: Express) {
  // POST /api/factory/advances/post-repayment-vouchers — fix missing repayment accounting
  app.post(
    "/api/factory/advances/post-repayment-vouchers",
    requireAuth,
    validateRequest(postRepaymentVouchersInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.body.companyId || getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { cashAccountId: rawAcctId, repaymentDate } = req.body;
        const cashAccountId = parseInt(rawAcctId);
        if (!cashAccountId || isNaN(cashAccountId))
          return res.status(400).json({ message: "cashAccountId is required" });
        if (!repaymentDate) return res.status(400).json({ message: "repaymentDate is required" });

        const [cashAcct] = await db
          .select({ id: ledgerAccounts.id })
          .from(ledgerAccounts)
          .where(and(eq(ledgerAccounts.id, cashAccountId), eq(ledgerAccounts.companyId, companyId)));
        if (!cashAcct) return res.status(400).json({ message: "Cash account not found" });

        const payableAcct = await findOrCreateSalaryPayableAccount(companyId);

        const result = await postMissingSalaryRepaymentVouchers({
          companyId,
          cashAccountId,
          repaymentDate,
          payableAccountId: payableAcct.id,
        });

        res.json({ message: `Posted ${result} missing repayment voucher(s) successfully.`, posted: result });
      } catch (error: unknown) {
        logger.error("Error in post-repayment-vouchers:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
