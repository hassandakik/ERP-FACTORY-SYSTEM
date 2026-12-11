/**
 * Account statement & detail routes.
 *
 * Deleted-voucher listings, pre-period opening balances, statement PDF
 * rendering, and statement Excel export for a specific account. Extracted
 * from accountRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";
import { eq, and } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { requireAuth } from "../../auth";
import { getPartyBalance } from "../../services/accounting/balances/ledgerBalanceEngine";
import { loadCustomerNotInLedger } from "../../services/accounting/balances/customerLedgerStatement";
import { getCustomerByLedgerId } from "../../lib/factoryCustomerLedger";
import { projectCustomerStatementLines } from "../factory/customers-core/heldUnfinalizedCustomerCharges";
import { requireFactoryAgentStatementAccount } from "../../middleware/factoryAgentAccountScope";
import { bankAccounts, customers, employees, fixedAssets, ledgerAccounts, voucherEntries } from "@shared/schema";
import {
  registerAccountDeletedVoucherRoutes,
  registerAccountStatementPdfRoutes,
} from "./registerAccountDeletedVoucherAndPdfRoutes";
import { loadAccountStatementExportData } from "./loadAccountStatementExportData";
import { sendAccountStatementExcel } from "./sendAccountStatementExcel";

export function registerAccountStatementRoutes(app: Express) {
  registerAccountDeletedVoucherRoutes(app);

  const readAgentPrePeriodBalance = async (req: Request, res: Response) => {
    try {
      const accountType = req.params.type;
      const accountId = parseInt(req.params.id);
      const endDateRaw = req.query.endDate;
      const companyId = (req.path ?? "").toLowerCase().startsWith("/api/factory/agents/")
        ? req.session.factoryCompanyId || req.session.currentCompanyId
        : req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (isNaN(accountId)) return res.status(400).json({ message: "Invalid account ID" });
      if (endDateRaw !== undefined && typeof endDateRaw !== "string") {
        return res.status(400).json({ message: "endDate must be a single YYYY-MM-DD value" });
      }
      const endDate = endDateRaw;
      const endDateValidation = validateStatementDateRange(undefined, endDate);
      if (!endDateValidation.ok) return res.status(400).json({ message: endDateValidation.message });

      const typeToColumn: Record<string, PgColumn> = {
        ledger: voucherEntries.ledgerAccountId,
        bank: voucherEntries.bankAccountId,
        "fixed-asset": voucherEntries.fixedAssetId,
        supplier: voucherEntries.supplierId,
        employee: voucherEntries.employeeId,
        customer: voucherEntries.customerId,
      };
      const entryColumn = typeToColumn[accountType];
      if (!entryColumn) return res.status(400).json({ message: "Unknown account type" });

      // A customer, or a ledger account a customer owns, opens at the balance
      // engine's period opening: the customer's opening plus the lines the
      // engine attributes to it before endDate (effective-date basis). Amounts
      // not yet in the ledger before endDate are reported separately.
      let customerOwnerId: number | null = null;
      if (accountType === "customer" || accountType === "ledger") {
        if (accountType === "customer") {
          const [cust] = await db
            .select({ id: customers.id })
            .from(customers)
            .where(and(eq(customers.id, accountId), eq(customers.companyId, companyId)));
          if (!cust) return res.status(404).json({ message: "Account not found" });
          customerOwnerId = cust.id;
        } else {
          const [acct] = await db
            .select({ id: ledgerAccounts.id })
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)));
          if (!acct) return res.status(404).json({ message: "Account not found" });
          const owner = await getCustomerByLedgerId(accountId);
          if (owner && owner.companyId === companyId) customerOwnerId = owner.id;
        }
      }
      if (customerOwnerId !== null) {
        const window = { companyId, customerId: customerOwnerId, from: endDate ?? null, to: null };
        const [party, notInLedger] = await Promise.all([
          getPartyBalance(db, { companyId, kind: "customer", id: customerOwnerId, from: endDate ?? null }),
          loadCustomerNotInLedger(db, window),
        ]);
        const held = endDate
          ? await projectCustomerStatementLines(companyId, customerOwnerId, [], endDate, null)
          : null;
        return res.json({
          balance: toMoney(party?.opening)
            .minus(held?.heldBefore ?? 0)
            .toNumber(),
          notInLedgerBefore: endDate ? notInLedger.prePeriodTotal : "0.00",
        });
      }

      if (accountType === "supplier") {
        // The balance engine's period opening (wave 13): the supplier's opening
        // with its side, counted in the supplier's own company only, plus the
        // lines the engine attributes to it before endDate. Cr positive.
        const party = await getPartyBalance(db, { companyId, kind: "supplier", id: accountId, from: endDate ?? null });
        return res.json({ balance: toMoney(party?.opening).negated().toNumber() });
      }

      // Every other family opens at the balance engine's period opening (wave
      // 17 A), Dr positive: the master's opening with its side (a sideless
      // ledger opening takes its type's usual side, it was Dr), plus the lines
      // the engine attributes to it before endDate, in this company's vouchers,
      // by COALESCE(effective_date, voucher_date). Line ownership is the
      // engine's (ledger > bank > fixed asset > employee): a line naming both a
      // ledger account and a bank is the ledger account's, so it is no longer
      // counted on the bank as well.
      const engineKind = (
        { ledger: "ledger", bank: "bank", "fixed-asset": "fixedAsset", employee: "employee" } as const
      )[accountType as "ledger" | "bank" | "fixed-asset" | "employee"];
      if (!engineKind) return res.json({ balance: 0 });
      const masterTable = {
        ledger: { table: ledgerAccounts, id: ledgerAccounts.id, company: ledgerAccounts.companyId },
        bank: { table: bankAccounts, id: bankAccounts.id, company: bankAccounts.companyId },
        fixedAsset: { table: fixedAssets, id: fixedAssets.id, company: fixedAssets.companyId },
        employee: { table: employees, id: employees.id, company: employees.companyId },
      }[engineKind];
      const [master] = await db
        .select({ id: masterTable.id })
        .from(masterTable.table)
        .where(and(eq(masterTable.id, accountId), eq(masterTable.company, companyId)));
      if (!master) return res.status(404).json({ message: "Account not found" });
      const party = await getPartyBalance(db, { companyId, kind: engineKind, id: accountId, from: endDate ?? null });
      const balance = toMoney(party?.opening);

      res.json({ balance: balance.toNumber() });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  };
  app.get("/api/accounts/:type/:id/pre-period-balance", requireAuth, (req, res) => readAgentPrePeriodBalance(req, res));
  app.get(
    "/api/factory/agents/:type/:id/pre-period-balance",
    requireAuth,
    requireFactoryAgentStatementAccount,
    readAgentPrePeriodBalance
  );
  registerAccountStatementPdfRoutes(app);
  registerAccountStatementExcelRoutes(app);
}

function registerAccountStatementExcelRoutes(app: Express) {
  app.get("/api/accounts/statement/export-excel", requireAuth, async (req: Request, res: Response) => {
    try {
      const accountStatementExportDataResult = await loadAccountStatementExportData(req, res);
      if (accountStatementExportDataResult.done) return accountStatementExportDataResult.value;
      const {
        sheet,
        workbook,
        accountName,
        navyFill,
        allBorders,
        lightBlueFill,
        numFmt,
        enrichedRows,
        greyFill,
        totalDr,
        totalCr,
        closingBalanceSide2,
        closingBalance2,
        txRows,
        hdr,
      } = accountStatementExportDataResult;

      return await sendAccountStatementExcel(
        {
          enrichedRows,
          sheet,
          allBorders,
          greyFill,
          numFmt,
          totalDr,
          totalCr,
          navyFill,
          closingBalanceSide2,
          closingBalance2,
          lightBlueFill,
          workbook,
          txRows,
          accountName,
          hdr,
        },
        res
      );
    } catch (err: unknown) {
      logger.error("Account statement Excel error:", { error: err });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
