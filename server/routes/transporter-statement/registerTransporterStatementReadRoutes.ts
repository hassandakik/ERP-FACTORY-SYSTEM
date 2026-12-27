// Extracted from ./transporterStatementRoutes.ts
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { ledgerAccounts } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { parseId } from "../../lib/parseId";
import { toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import {
  allocateTransporterPaymentsFifo,
  buildTransporterStatementRows,
  loadContainerPlates,
  loadTransporterPaymentTermsDays,
  loadTransporterStatementEntries,
} from "../../services/transporter-statement/transporterStatementLedger";
import { windowTransporterStatement } from "./transporterStatementPeriod";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerTransporterStatementReadRoutes(app: Express) {
  // GET /api/transporter-statement/:accountId/statement
  app.get("/api/transporter-statement/:accountId/statement", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const accountId = parseId(req.params.accountId);
      if (accountId === null) return res.status(400).json({ message: "Invalid account ID" });

      const { dateFrom, dateTo } = req.query as { dateFrom?: string; dateTo?: string };

      // Verify account belongs to this company
      const [account] = await db
        .select()
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)))
        .limit(1);
      if (!account) return res.status(404).json({ message: "Account not found" });

      const paymentTermsDays = await loadTransporterPaymentTermsDays(companyId, accountId);

      // Fetch all voucher entries for this account (all time for running balance)
      const allRows = await loadTransporterStatementEntries(companyId, accountId);

      // Fetch containers for this company (for number plate / offload date lookup)
      const containerMap = await loadContainerPlates(companyId);

      // Opening balance
      const ob = toMoney(account.openingBalance);
      const obSide = account.openingBalanceSide;
      const openingRunningBalance: Decimal = obSide === "Dr" ? ob.neg() : ob;

      const paidMap = allocateTransporterPaymentsFifo(allRows, ob, obSide);

      // Build rows with running balance
      const built = buildTransporterStatementRows(allRows, {
        openingRunningBalance,
        containerMap,
        paymentTermsDays,
        paidMap,
      });
      const { filteredRows, filteredOpeningBalance, closingBalance } = windowTransporterStatement(
        built.statementRows,
        openingRunningBalance.toFixed(2),
        { dateFrom, dateTo }
      );

      res.json({
        account: {
          id: account.id,
          name: account.name,
          code: account.code,
          openingBalance: account.openingBalance,
          openingBalanceSide: account.openingBalanceSide,
        },
        paymentTermsDays,
        openingBalance: filteredOpeningBalance,
        closingBalance,
        rows: filteredRows,
      });
    } catch (err: unknown) {
      logger.error("[TransporterStatement]", { error: err });
      sendHttpError(res, err);
    }
  });
}
