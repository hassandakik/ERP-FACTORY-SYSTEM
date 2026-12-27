/**
 * advanceAccountingRoutes: AdvanceRepayment endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { SQL } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { errorBody, errorStatus, HttpError, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, desc, isNull } from "drizzle-orm";
import { factoryWorkers, factoryWorkerAdvances, factoryAdvanceRepayments, ledgerAccounts } from "@shared/schema";

import { getFactoryCompanyId, receiptAccountCondition, writeDaybookEntry } from "./_helpers";
import { parseMoneyInput, toMoney } from "../../../lib/money";
import {
  pairLines,
  postErpVoucherTx,
  sessionPostingActor,
} from "../../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { z } from "zod";
import { findOrCreateLedger } from "../../../services/payroll/_payrollAccountingHelper";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { sendBoundedList } from "../../../lib/sqlListPage";

const numeric = z.union([z.number(), z.string()]);
const text = z.string().nullable().optional();

const createRepaymentInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    companyId: numeric.optional(),
    amount: z.union([
      z.number(),
      z
        .string()
        .trim()
        .regex(/^(?:\d+(?:\.\d*)?|\.\d+)$/, "Enter a USD amount"),
    ]),
    repaymentDate: z.iso.date().nullish(),
    requireReceipt: z.boolean().optional(),
    cashAccountId: numeric.nullable().optional(),
    notes: text,
    advanceId: z.unknown().optional(), // sent by client/src/pages/factory/factory-worker-detail/useFactoryWorkerDetailMutations.ts; not used
    // Request identity: the client fetch guard adds it and operationalVoucherRequestBoundary claims it.
    clientRequestId: z.string().optional(),
  }),
} satisfies RequestSchemas;

function advanceRepaymentList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select()
        .from(factoryAdvanceRepayments)
        .where(scope)
        .orderBy(desc(factoryAdvanceRepayments.repaymentDate), desc(factoryAdvanceRepayments.id))
        .limit(limit)
        .offset(offset),
    count: () => db.$count(factoryAdvanceRepayments, scope),
  };
}

export function registerAdvanceRepaymentRoutes(app: Express) {
  app.get("/api/factory/advances/:id/repayments", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const advanceId = parseId(req.params.id);
      if (advanceId === null) return res.status(400).json({ message: "Invalid id" });

      const [advance] = await db
        .select()
        .from(factoryWorkerAdvances)
        .where(and(eq(factoryWorkerAdvances.id, advanceId), eq(factoryWorkerAdvances.companyId, companyId)));
      if (!advance) return res.status(404).json({ message: "Advance not found" });

      const scope = and(
        eq(factoryAdvanceRepayments.advanceId, advanceId),
        eq(factoryAdvanceRepayments.companyId, companyId)
      );
      await sendBoundedList(req, res, advanceRepaymentList(scope));
    } catch (error: unknown) {
      logger.error("Error fetching advance repayments:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.post(
    "/api/factory/advances/:id/repayments",
    requireAuth,
    validateRequest(createRepaymentInput),
    async (req: Request, res: Response) => {
      try {
        const { params, body } = validatedInput(req, createRepaymentInput);
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        if (body.companyId != null && Number(body.companyId) !== companyId) {
          return res.status(403).json({ message: "Advance belongs to a different company selection" });
        }
        const advanceId = params.id;
        const amount = parseMoneyInput(body.amount)?.toDecimalPlaces(2);
        if (!amount || amount.lte(0)) return res.status(400).json({ message: "Amount must be at least $0.01" });
        const cashAccountId = parseOptionalId(body.cashAccountId);
        if (body.cashAccountId != null && body.cashAccountId !== "" && !cashAccountId) {
          return res.status(400).json({ message: "Invalid receiving account" });
        }
        const repaymentDate = body.repaymentDate || getClientDate(req);

        const result = await db.transaction(async (tx) => {
          const [advance] = await tx
            .select()
            .from(factoryWorkerAdvances)
            .where(and(eq(factoryWorkerAdvances.id, advanceId), eq(factoryWorkerAdvances.companyId, companyId)))
            .for("update");
          if (!advance) throw new HttpError(404, "Advance not found");
          const balance = toMoney(advance.remainingBalance);
          if (advance.fullyPaid || balance.lte(0)) throw new HttpError(400, "This advance is already fully paid");
          if (amount.gt(balance)) throw new HttpError(400, `Repayment exceeds the remaining $${balance.toFixed(2)}`);
          if (repaymentDate < advance.advanceDate) throw new HttpError(400, "Repayment date precedes the advance");

          // Existing worker-profile loans also support recording a repayment without a voucher.
          const requireReceipt = body.requireReceipt || advance.repaymentType !== "manual_repayment";
          if (requireReceipt && !cashAccountId) throw new HttpError(400, "Select the receiving cash or bank account");
          if (cashAccountId) {
            const resolveRequireReceiptReceiptAccount = () => (requireReceipt ? receiptAccountCondition() : undefined);
            const [account] = await tx
              .select({ id: ledgerAccounts.id })
              .from(ledgerAccounts)
              .where(
                and(
                  eq(ledgerAccounts.id, cashAccountId),
                  eq(ledgerAccounts.companyId, companyId),
                  isNull(ledgerAccounts.deletedAt),
                  resolveRequireReceiptReceiptAccount()
                )
              );
            if (!account) throw new HttpError(400, "Select an available receiving account in this company");
          }
          const [worker] = await tx
            .select({ fullName: factoryWorkers.fullName })
            .from(factoryWorkers)
            .where(and(eq(factoryWorkers.id, advance.workerId), eq(factoryWorkers.companyId, companyId)));
          if (!worker) throw new HttpError(404, "Worker not found");
          const buildValuesInput = () => ({
            companyId,
            advanceId,
            workerId: advance.workerId,
            repaymentDate,
            amount: amount.toFixed(2),
            cashAccountId,
            notes: body.notes || null,
          });
          const [repayment] = await tx.insert(factoryAdvanceRepayments).values(buildValuesInput()).returning();
          const newBalance = balance.minus(amount);
          const [updatedAdvance] = await tx
            .update(factoryWorkerAdvances)
            .set({ remainingBalance: newBalance.toFixed(2), fullyPaid: newBalance.isZero() })
            .where(and(eq(factoryWorkerAdvances.id, advanceId), eq(factoryWorkerAdvances.companyId, companyId)))
            .returning();

          const narration = `Advance repayment from ${worker.fullName}: $${amount.toFixed(2)} (advance #${advanceId})`;
          let voucherNumber: string | null = null;
          if (cashAccountId) {
            const advancesAccount = await findOrCreateLedger(
              companyId,
              "Factory Worker Advances",
              "Asset",
              undefined,
              tx
            );
            if (cashAccountId === advancesAccount.id) throw new HttpError(400, "Choose a different receiving account");
            const { voucher } = await postErpVoucherTx(tx, {
              companyId,
              voucherNumber: `RECEIPT-REPAY-${repayment.id}-1`,
              voucherType: "Receipt",
              voucherDate: repaymentDate,
              description: narration,
              currency: "USD",
              sourceModule: "FACTORY",
              lines: pairLines(
                { ledgerAccountId: cashAccountId },
                { ledgerAccountId: advancesAccount.id },
                amount,
                narration
              ),
              source: { type: "advance-repayment", id: repayment.id },
              actor: sessionPostingActor(req, "Worker advance repayment"),
            });
            voucherNumber = voucher.voucherNumber;
          }
          const buildWriteDaybookEntryInput = () => ({
            companyId,
            txDate: repaymentDate,
            txType: "ADVANCE_REPAYMENT",
            referenceId: repayment.id,
            referenceTable: "factory_advance_repayments",
            description: narration,
            amountCurrency: amount.toNumber(),
            currencyCode: "USD",
            amountUsd: amount.toNumber(),
            createdBy: req.session.userId ?? undefined,
          });
          await writeDaybookEntry(tx, buildWriteDaybookEntryInput());
          return { repayment, advance: updatedAdvance, voucherNumber };
        });

        res.json(result);
      } catch (error: unknown) {
        logger.error("Error recording advance repayment:", { error });
        res.status(errorStatus(error)).json(errorBody(error));
      }
    }
  );
}
