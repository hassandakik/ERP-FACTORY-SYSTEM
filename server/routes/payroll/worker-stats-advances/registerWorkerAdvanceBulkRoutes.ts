// Extracted from ./advanceAdminRoutes.ts
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { findLedgerAccountByRoleName } from "../../../services/accounting/ledgerRoleIdentity";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, sql } from "drizzle-orm";
import { postErpVoucherTx } from "../../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { factoryWorkers, factoryWorkerAdvances, ledgerAccounts } from "@shared/schema";
import { getFactoryCompanyId, writeDaybookEntry } from "./helpers";
import { parseMoneyInput } from "../../../lib/money";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";

export const numeric = z.union([z.number(), z.string()]);

export const text = z.string().nullable().optional();

// The handler parses ids with parseInt and amounts with parseMoneyInput,
// skips rows without a worker or a positive amount and answers its own 400s.
const bulkAdvancesInput = {
  query: emptyQuery,
  body: z.strictObject({
    items: z
      .array(z.strictObject({ workerId: numeric.nullable().optional(), amount: numeric.nullable().optional() }))
      .nullable()
      .optional(),
    advanceDate: text,
    cashAccountId: numeric.nullable().optional(),
    repaymentType: text,
    notes: text,
    // Phase 5 request identity: the client fetch guard adds it and the voucher-path boundary claims it.
    clientRequestId: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function registerWorkerAdvanceBulkRoutes(app: Express) {
  app.post(
    "/api/factory/advances/bulk",
    requireAuth,
    validateRequest(bulkAdvancesInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const {
          items,
          advanceDate,
          cashAccountId: rawCashAccountId,
          repaymentType: rawRepaymentType,
          notes,
        } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "No items provided" });
        }

        const advDate = advanceDate || getClientDate(req);
        const cashAccountId = rawCashAccountId ? parseInt(rawCashAccountId) : null;
        const repaymentType = rawRepaymentType === "manual_repayment" ? "manual_repayment" : "salary_deduction";

        if (cashAccountId) {
          const [acct] = await db
            .select({ id: ledgerAccounts.id })
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.id, cashAccountId), eq(ledgerAccounts.companyId, companyId)));
          if (!acct) return res.status(400).json({ message: "Cash account not found for this company" });
        }

        const results = await db.transaction(async (tx) => {
          // Resolve or create the "Factory Worker Advances" ledger account once
          let advancesAccountId: number | null = null;
          if (cashAccountId) {
            let advancesAccount: { id: number } | undefined = await findLedgerAccountByRoleName(
              tx,
              companyId,
              "Factory Worker Advances"
            );
            if (!advancesAccount) {
              const maxCodeResult = await tx
                .select({ maxCode: sql<number | null>`MAX(CAST(code AS INTEGER))` })
                .from(ledgerAccounts)
                .where(and(eq(ledgerAccounts.companyId, companyId), sql`code ~ '^[0-9]+$'`));
              const nextCode = String((maxCodeResult[0]?.maxCode ?? 0) + 1);
              [advancesAccount] = await tx
                .insert(ledgerAccounts)
                .values({
                  companyId,
                  code: nextCode,
                  name: "Factory Worker Advances",
                  accountType: "Asset",
                  active: true,
                  isHidden: false,
                })
                .returning();
            }
            advancesAccountId = advancesAccount.id;
          }

          const created: unknown[] = [];
          for (const item of items) {
            const workerId = parseInt(item.workerId);
            const amount = parseMoneyInput(item.amount)?.toDecimalPlaces(2) ?? null;
            if (!workerId || !amount || amount.lte(0)) continue;

            const [worker] = await tx
              .select({ fullName: factoryWorkers.fullName })
              .from(factoryWorkers)
              .where(and(eq(factoryWorkers.id, workerId), eq(factoryWorkers.companyId, companyId)));
            if (!worker) continue;
            const buildValuesInput = () => ({
              companyId,
              workerId,
              advanceDate: advDate,
              amount: amount.toFixed(2),
              remainingBalance: amount.toFixed(2),
              cashAccountId,
              notes: notes || null,
              repaymentType,
            });
            const [advance] = await tx.insert(factoryWorkerAdvances).values(buildValuesInput()).returning();

            if (cashAccountId && advancesAccountId) {
              const narration = `Advance to ${worker.fullName}: $${amount.toFixed(2)}`;
              const voucherNumber = `PAYMENT-ADV-${advance.id}-1`;
              await postErpVoucherTx(tx, {
                companyId,
                voucherNumber,
                voucherType: "Payment",
                voucherDate: advDate,
                description: narration,
                currency: "USD",
                sourceModule: "FACTORY",
                lines: [
                  { ledgerAccountId: advancesAccountId, debit: amount.toFixed(2), narration: narration },
                  { ledgerAccountId: cashAccountId, credit: amount.toFixed(2), narration: narration },
                ],
                source: { type: "worker-advance", id: advance.id },
              });
            }
            const buildWriteDaybookEntryInput = () => ({
              companyId,
              txDate: advDate,
              txType: "ADVANCE_GIVEN",
              referenceId: advance.id,
              referenceTable: "factory_worker_advances",
              description: `Advance given to ${worker.fullName}: $${amount.toFixed(2)}`,
              amountCurrency: amount.toNumber(),
              amountUsd: amount.toNumber(),
              createdBy: req.session.userId ?? undefined,
            });
            await writeDaybookEntry(tx, buildWriteDaybookEntryInput());

            created.push({ ...advance, workerName: worker.fullName });
          }
          return created;
        });

        res.json({ created: results.length, advances: results });
      } catch (error: unknown) {
        logger.error("Error creating bulk advances:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
