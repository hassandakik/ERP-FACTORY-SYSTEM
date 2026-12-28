// Extracted from ./accountTransactionRoutes.ts
import { runWithUserCompanies } from "../../services/security/addedCompanyScope";
import type { Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { toMoney } from "../../lib/money";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { authorizeCompanyIdParam } from "../helpers/supplierBalanceHelpers";
import { statementWindow } from "../helpers/statementWindow";
import type { StatementWindow } from "../../services/helpers/statementWindow";
import { getCustomerByLedgerId } from "../../lib/factoryCustomerLedger";
import { customers } from "@shared/schema";
import {
  customerLedgerNetBefore,
  loadCustomerLedgerLines,
  loadCustomerNotInLedger,
} from "../../services/accounting/balances/customerLedgerStatement";
import { projectCustomerStatementLines } from "../../services/factory/customers-core/heldUnfinalizedCustomerCharges";
import { enrichCustomerLedgerDestinations } from "../../services/accounting/balances/customerStatementDestination";
import { statementResponse } from "./accountTransactionRoutesHelpers";
import { sendAgentStatementHistory, sendAgentStatementHistoryError } from "./sendAgentStatementHistory";

/**
 * Step 1 of `readAgentLedgerTransactions`: a ledger account owned by a customer
 * answers with that customer's ledger statement (an early return for the caller).
 */
export async function readAgentLedgerTransactionsStep1(args: {
  ledgerAccountId: number;
  companyId: number;
  rawStart: StatementWindow["rawStart"];
  effectiveEndDate: StatementWindow["effectiveEndDate"];
  asOfDate: StatementWindow["asOfDate"];
}) {
  const { ledgerAccountId, companyId, rawStart, effectiveEndDate, asOfDate } = args;
  const owner = await getCustomerByLedgerId(ledgerAccountId);
  if (owner && owner.companyId === companyId) {
    const window = { companyId, customerId: owner.id, from: rawStart ?? null, to: effectiveEndDate };
    const [lines, preNetBalance, notInLedger] = await Promise.all([
      loadCustomerLedgerLines(db, window),
      customerLedgerNetBefore(db, companyId, owner.id, rawStart),
      loadCustomerNotInLedger(db, window),
    ]);
    // Legacy CHARGE-PRE freight remains in the audit ledger, but must not
    // surface as receivable in customer-owned Accounts / Factory Agents.
    const projected = await projectCustomerStatementLines(companyId, owner.id, lines, rawStart, effectiveEndDate);
    return {
      done: true as const,
      value: statementResponse(
        await enrichCustomerLedgerDestinations(
          companyId,
          owner.id,
          projected.rows.map((row) => ({ ...row, entryId: row.id }))
        ),
        {
          preNetBalance: toMoney(preNetBalance).minus(projected.heldBefore).toNumber(),
          asOfDate,
          startDate: rawStart ?? null,
          endDate: effectiveEndDate,
          customerId: owner.id,
          notInLedger: {
            ...notInLedger,
            rows: await enrichCustomerLedgerDestinations(companyId, owner.id, notInLedger.rows),
          },
        }
      ),
    };
  }
  return { done: false as const };
}

// Get transactions for a specific customer (maps customerBalances to voucher-entry format)
const sendCustomerTransactions = async (req: Request, res: Response) => {
  try {
    const customerId = parseInt(req.params.id);
    if (isNaN(customerId)) {
      return res.status(400).json({ message: "Invalid customer ID" });
    }

    // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
    // no endDate lists everything posted; future-dated lines are flagged.
    const { rawStart, effectiveEndDate, asOfDate } = statementWindow(req);

    // Load customer to get authoritative company scope
    const [customer] = await db.select().from(customers).where(eq(customers.id, customerId));
    if (!customer) return res.status(404).json({ message: "Customer not found" });
    const companyId = customer.companyId;

    // Authorize: confirm the logged-in user can access this company
    const authorizedCompanyId = await authorizeCompanyIdParam(req, companyId);
    if (authorizedCompanyId === null) {
      return res.status(403).json({ message: "No access to this account's company" });
    }

    // The customer's ledger lines under the balance engine's rules, so
    // opening + preNetBalance + these rows is the engine closing (the
    // trial balance's customer row, /api/customers/stats, the voucher
    // sidebar). Amounts not yet in the ledger (factory POS credit sales,
    // unposted factory invoices, cache-only rows) are listed separately in
    // `notInLedger` and never added to the rows or preNetBalance.
    return await sendAgentStatementHistory(req, res, companyId, "customer", customerId, async () => {
      const window = { companyId, customerId, from: rawStart ?? null, to: effectiveEndDate };
      const [mapped, preNetBalance, notInLedger] = await Promise.all([
        loadCustomerLedgerLines(db, window),
        customerLedgerNetBefore(db, companyId, customerId, rawStart),
        loadCustomerNotInLedger(db, window),
      ]);

      const projected = await projectCustomerStatementLines(companyId, customerId, mapped, rawStart, effectiveEndDate);
      return statementResponse(
        await enrichCustomerLedgerDestinations(
          companyId,
          customerId,
          projected.rows.map((row) => ({ ...row, entryId: row.id }))
        ),
        {
          preNetBalance: toMoney(preNetBalance).minus(projected.heldBefore).toNumber(),
          asOfDate,
          startDate: rawStart ?? null,
          endDate: effectiveEndDate,
          customerId,
          notInLedger: {
            ...notInLedger,
            rows: await enrichCustomerLedgerDestinations(companyId, customerId, notInLedger.rows),
          },
        }
      );
    });
  } catch (error: unknown) {
    if (sendAgentStatementHistoryError(res, error)) return;
    sendHttpError(res, error);
  }
};
/** The account may belong to any of the user's companies; `sendCustomerTransactions` checks membership of its own one. */
export const handleGetAccountsCustomerIdTransactions = (req: Request, res: Response) =>
  runWithUserCompanies(req.session?.userId, () => sendCustomerTransactions(req, res));
