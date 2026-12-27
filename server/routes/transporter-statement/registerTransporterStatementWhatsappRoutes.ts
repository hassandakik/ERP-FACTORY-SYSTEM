// Extracted from ./transporterStatementRoutes.ts to keep that module under the source-size cap.
import { loadFileDates } from "../../lib/fileDates";
import { utcToday } from "../../lib/dateUtils";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db, type RawQueryRow } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { ledgerAccounts } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { parseId } from "../../lib/parseId";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  getActiveRecipients,
  sendWhatsAppFileToChatId,
  sendWhatsAppTextToChatId,
} from "../../services/whatsappService";
import { toPositiveInteger } from "@shared/typeGuards";
import { MoneyDecimal, sumMoney, toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import type { TransporterSummaryRow, AllocationTotalRow } from "./transporterStatementRows";
import { registerTransporterSettingsRoutes, accountParams } from "./registerTransporterSettingsRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
export { addDays, extractContainerNumber, type TransporterStatementRow } from "./transporterStatementRows";

// ── helpers ──────────────────────────────────────────────────────────────────

const sendWhatsappInput = {
  params: accountParams,
  query: emptyQuery,
  body: z.strictObject({
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    imageBase64: z.string().optional(),
  }),
} satisfies RequestSchemas;

async function loadPaidByCreditEntry(companyId: number) {
  // Fetch paid amounts from allocations
  const allocRows = await db.execute<RawQueryRow<AllocationTotalRow>>(sql`
        SELECT credit_entry_id, SUM(allocated_amount) AS paid_amount
        FROM transporter_payment_allocations
        WHERE company_id = ${companyId}
        GROUP BY credit_entry_id
      `);
  const buildPaidMap = () => {
    const paidMap = new Map<number, Decimal>();
    for (const a of allocRows.rows) {
      const creditEntryId = toPositiveInteger(a.credit_entry_id);
      if (creditEntryId === undefined) continue;
      paidMap.set(creditEntryId, toMoney(a.paid_amount as string | number | null));
    }
    return paidMap;
  };
  return buildPaidMap();
}

export function registerTransporterStatementWhatsappRoutes(app: Express) {
  registerTransporterSettingsRoutes(app);

  // POST /api/transporter-statement/:accountId/send-whatsapp
  // Sends a text summary of the outstanding balance to all active WhatsApp recipients.
  app.post(
    "/api/transporter-statement/:accountId/send-whatsapp",
    requireAuth,
    requireNonPOS,
    validateRequest(sendWhatsappInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const accountId = parseId(req.params.accountId);
        if (accountId === null) return res.status(400).json({ message: "Invalid account ID" });

        const { dateFrom, dateTo, imageBase64 } = z
          .object({
            dateFrom: z.string().optional(),
            dateTo: z.string().optional(),
            imageBase64: z.string().optional(),
          })
          .parse(req.body);

        // Verify account
        const [account] = await db
          .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
          .from(ledgerAccounts)
          .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)))
          .limit(1);
        if (!account) return res.status(404).json({ message: "Account not found" });

        // Fetch all entries (unbounded) for running balance
        const rawEntries = await db.execute<RawQueryRow<TransporterSummaryRow>>(sql`
        SELECT ve.id, ve.debit_amount, ve.credit_amount, v.voucher_date
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id
        WHERE ve.ledger_account_id = ${accountId}
          AND v.company_id = ${companyId}
          AND v.deleted_at IS NULL
          AND (v.optional IS DISTINCT FROM true)
        ORDER BY v.voucher_date ASC, ve.id ASC
      `);

        const paidMap = await loadPaidByCreditEntry(companyId);

        const allRows = rawEntries.rows;
        const charged: Decimal[] = [];
        const paidOut: Decimal[] = [];
        let runningBalance: Decimal = new MoneyDecimal(0);
        let overdueCount = 0;
        const now = utcToday();

        calculateStatementTotals();
        const totalCharged = sumMoney(charged);
        const totalPaid = sumMoney(paidOut);

        const fmt = (n: Decimal) =>
          n
            .toDecimalPlaces(2)
            .toNumber()
            .toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        const periodLine = getPeriodLine(dateFrom, dateTo);

        const message = [
          `*Transporter Statement*`,
          `Account: ${account.name}`,
          periodLine,
          ``,
          `Total Charged: ${fmt(totalCharged)}`,
          `Total Paid:    ${fmt(totalPaid)}`,
          `*Outstanding:  ${fmt(runningBalance)}*`,
          overdueCount > 0 ? `⚠️ ${overdueCount} entry/entries overdue` : `All entries current`,
          ``,
          `Sent on ${(await loadFileDates(req.session.userId)).day(new Date())}`,
        ].join("\n");

        const recipients = await getActiveRecipients();
        if (!recipients.length) {
          return res.status(400).json({ message: "No active WhatsApp recipients configured" });
        }

        let sent = 0;
        let failed = 0;
        const errors: string[] = [];

        if (imageBase64) {
          // Send as image
          const base64Data = String(imageBase64).replace(/^data:image\/\w+;base64,/, "");
          const buffer = Buffer.from(base64Data, "base64");
          const fileName = `TransporterStatement_${account.name}_${utcToday()}.png`;
          for (const r of recipients) {
            const result = await sendWhatsAppFileToChatId(r.chatId, buffer, fileName, message, "image/png");

            recordDocumentResult();

            function recordDocumentResult() {
              if (result.success) {
                sent++;
              } else {
                failed++;
                if (result.error) errors.push(result.error);
              }
            }
          }
        } else {
          // Fallback: send as text
          for (const r of recipients) {
            const result = await sendWhatsAppTextToChatId(r.chatId, message);

            recordTextResult();

            function recordTextResult() {
              if (result.success) {
                sent++;
              } else {
                failed++;
                if (result.error) errors.push(result.error);
              }
            }
          }
        }

        res.json({ ok: true, sent, failed, errors });

        function calculateStatementTotals() {
          for (const row of allRows) {
            const debit = toMoney(row.debit_amount);
            const credit = toMoney(row.credit_amount);
            runningBalance = runningBalance.plus(credit).minus(debit);
            const inRange = getInRange(dateFrom, row, dateTo);
            if (inRange) {
              charged.push(credit);
              paidOut.push(debit);
            }
            if (credit.gt(0)) {
              const paid = getPaid(paidMap, row);
              if (paid.lt(credit.minus(0.005)) && row.voucher_date <= now) overdueCount++;
            }
          }
        }
      } catch (err: unknown) {
        logger.error("[TransporterStatement/send-whatsapp]", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}

function getPeriodLine(dateFrom: string | undefined, dateTo: string | undefined) {
  return dateFrom && dateTo
    ? `Period: ${dateFrom} → ${dateTo}`
    : dateFrom
      ? `From: ${dateFrom}`
      : dateTo
        ? `To: ${dateTo}`
        : "All time";
}

function getInRange(dateFrom: string | undefined, row: RawQueryRow<TransporterSummaryRow>, dateTo: string | undefined) {
  return (!dateFrom || row.voucher_date >= dateFrom) && (!dateTo || row.voucher_date <= dateTo);
}

function getPaid(paidMap: Map<number, Decimal>, row: RawQueryRow<TransporterSummaryRow>) {
  return paidMap.get(row.id) ?? new MoneyDecimal(0);
}
