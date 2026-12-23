import { and, desc, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { expect } from "vitest";
import { companies, exchangeRates, vouchers } from "../../shared/schema";
import { db } from "../../server/db";

type Approved = { exact: { plan: { effect: Record<string, unknown> } } };
export async function exerciseForeignPostings<T extends Approved>({
  companyId,
  today,
  suffix,
  journalRequest,
  fx,
  expenseAccountId,
  incomeAccountId,
  approve,
  read,
  execute,
}: {
  companyId: number;
  today: string;
  suffix: string;
  journalRequest: { lines: Record<string, unknown>[] };
  fx: Record<string, unknown>;
  expenseAccountId: number;
  incomeAccountId: number;
  read: (key: string, input: Record<string, unknown>) => Promise<{ data: { revision: string } }>;
  approve: (key: string, request: Record<string, unknown>, reference: string) => Promise<T>;
  execute: (key: string, approved: T) => Promise<unknown>;
}) {
  for (const [currency, exchangeRate, amount] of [
    ["CDF", "2800", "14000.00"],
    ["CFA", "600", "3000.00"],
    ["XOF", "600", "3000.00"],
    ["EUR", "0.92", "4.60"],
    ["AUD", "1.5", "7.50"],
  ]) {
    await db.update(companies).set({ displayCurrency: currency }).where(eq(companies.id, companyId));
    await db
      .insert(exchangeRates)
      .values({ companyId, fromCurrency: "USD", toCurrency: currency, rate: exchangeRate, effectiveDate: today });
    const reference = "journal-" + currency + "-" + suffix;
    const journalFx = {
      ...journalRequest,
      currency,
      exchangeRate,
      clientReference: reference,
      lines: [
        { ...journalRequest.lines[0], amount: new Decimal(amount).times(2).toFixed(2) },
        { ...journalRequest.lines[1], amount },
        { ...journalRequest.lines[1], targetId: incomeAccountId, amount },
      ],
    };
    const planFx = await approve("journal_post", journalFx, reference);
    expect(planFx.exact.plan.effect).toMatchObject({ currency, exchangeRate, baseTotal: "10.000000" });
    await execute("journal_post", planFx);
    const [journal] = await db
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.companyId, companyId), eq(vouchers.voucherType, "Journal")))
      .orderBy(desc(vouchers.id))
      .limit(1);
    const { data } = await read("voucher_read", { voucherId: journal.id });
    expect(data).toMatchObject({
      baseTotal: "10.000000",
      exchangeRate,
      currency: currency === "XOF" ? "CFA" : currency,
    });
    const inverse = await approve(
      "voucher_reverse",
      {
        voucherId: journal.id,
        expectedRevision: data.revision,
        businessDate: today,
        reason: "Historical journal reversal",
      },
      "inverse-" + reference
    );
    await execute("voucher_reverse", inverse);
    for (const key of ["payment_post", "receipt_post"]) {
      const clientReference = [key, currency, suffix].join("-");
      const counterpartId = key === "payment_post" ? expenseAccountId : incomeAccountId;
      const request = { ...fx, currency, exchangeRate, amount, clientReference, counterpartId };
      const approved = await approve(key, request, clientReference);
      expect(approved.exact.plan.effect).toMatchObject({
        currency,
        exchangeRate,
        total: amount,
        baseTotal: "5.000000",
      });
      await execute(key, approved);
    }
  }
}
