import { db, type RawQueryRow } from "../../db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";
import { toPositiveInteger } from "@shared/typeGuards";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import type { TransporterSummaryRow, AllocationTotalRow } from "./transporterStatementRows";
import { accountParams } from "../../routes/transporter-statement/registerTransporterSettingsRoutes";

// ── helpers ──────────────────────────────────────────────────────────────────

export const sendWhatsappInput = {
  params: accountParams,
  query: emptyQuery,
  body: z.strictObject({
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    imageBase64: z.string().optional(),
  }),
} satisfies RequestSchemas;

export async function loadPaidByCreditEntry(companyId: number) {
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

export function getPeriodLine(dateFrom: string | undefined, dateTo: string | undefined) {
  return dateFrom && dateTo
    ? `Period: ${dateFrom} → ${dateTo}`
    : dateFrom
      ? `From: ${dateFrom}`
      : dateTo
        ? `To: ${dateTo}`
        : "All time";
}

export function getInRange(
  dateFrom: string | undefined,
  row: RawQueryRow<TransporterSummaryRow>,
  dateTo: string | undefined
) {
  return (!dateFrom || row.voucher_date >= dateFrom) && (!dateTo || row.voucher_date <= dateTo);
}

export function getPaid(paidMap: Map<number, Decimal>, row: RawQueryRow<TransporterSummaryRow>) {
  return paidMap.get(row.id) ?? new MoneyDecimal(0);
}
