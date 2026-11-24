// Extracted from ./statsNetProfitRoutes.ts
import { db } from "../../db";
import { containers } from "@shared/schema";
import { eq, and, or, sql, lte } from "drizzle-orm";
import { computeRentalOutstanding } from "./netProfitRentalSection";
import { type NetPositionPartyLine } from "../../services/accounting/balances/netPositionParties";
import { plusMoney, sumMoney, toMoney } from "../../lib/money";
import type { computeNetProfitIncomeStatement } from "./computeNetProfitIncomeStatement";

export async function computeNetProfitBalances({
  parties,
  categoryTotals,
  round2,
  forUsAccounts,
  onUsAccounts,
  snp1,
  companyRecord,
  ledgerStock,
  toDate,
  companyId,
  currentCfaRate,
  businessToday,
  forUsBreakdown,
  onUsBreakdown,
  expensesBreakdown,
  incomeBreakdown,
  expensesAccounts,
  incomeAccounts,
}: Pick<
  Extract<Awaited<ReturnType<typeof computeNetProfitIncomeStatement>>, { done: false }>,
  | "parties"
  | "categoryTotals"
  | "round2"
  | "forUsAccounts"
  | "onUsAccounts"
  | "snp1"
  | "companyRecord"
  | "ledgerStock"
  | "toDate"
  | "companyId"
  | "currentCfaRate"
  | "businessToday"
  | "forUsBreakdown"
  | "onUsBreakdown"
  | "expensesBreakdown"
  | "incomeBreakdown"
  | "expensesAccounts"
  | "incomeAccounts"
>) {
  // Customers, suppliers, payroll (Employees, netted), workers and bank
  // accounts (category "Bank", like a Bank ledger account) from the
  // balance engine. The salary-advance table and employees.current_balance
  // are no longer the figures: what they add over the ledger is reported in
  // `notInLedger` (the advance-named ledger accounts the table used to
  // replace are ledger balances and stay in the classification).
  const partyCategoryKey = (line: NetPositionPartyLine, side: "asset" | "liability") => {
    if (line.partyKind === "supplier") return side === "asset" ? "asset_Supplier Overpayment" : "liability_Suppliers";
    return `${side}_${line.category}`;
  };
  for (const [lines, side] of [
    [parties.forUs, "asset"],
    [parties.onUs, "liability"],
  ] as const) {
    for (const line of lines) {
      const key = partyCategoryKey(line, side);
      categoryTotals[key] = round2(plusMoney(categoryTotals[key] || 0, line.value));
      (side === "asset" ? forUsAccounts : onUsAccounts).push({
        ...(line.id !== undefined ? { id: line.id } : {}),
        ...(line.bankAccountId !== undefined ? { bankAccountId: line.bankAccountId } : {}),
        // The owner identity of the party row. The current-rate monetary
        // translation replaces customer rows by customer:id; without it a
        // customer could only be found by its linked ledger id, which the
        // valuation deliberately never keys (it belongs to the customer).
        partyKind: line.partyKind,
        partyId: line.partyId,
        name: line.name,
        code: line.code,
        value: line.value,
        category: line.category,
      });
    }
  }
  snp1.forUsTotal = round2(plusMoney(snp1.forUsTotal, parties.forUsTotal));
  snp1.onUsTotal = round2(plusMoney(snp1.onUsTotal, parties.onUsTotal));

  // Stock OTW — historical as of toDate (containers that were in transit on that date).
  // SP (supplier_partner) companies track OTW via the sp_goods_otw ledger account instead
  // of the containers table, so skip the container-based calculation to avoid double-counting.
  const isSpCompany = companyRecord?.companyType === "supplier_partner";
  // From the cut-over, Goods in Transit in the ledger carries the containers on the way.
  if (!isSpCompany && !ledgerStock) {
    // Rule: a container was OTW as of toDate if it was imported by then AND either
    //   (a) it is still OTW (never formally offloaded via the offload workflow), OR
    //   (b) it was formally offloaded AFTER toDate (so it was still in transit as of toDate).
    // A manually-entered tracking offloadDate does NOT indicate a formal offload — only
    // status='OFFLOADED' (set by the offload workflow) is authoritative. This keeps the
    // date-filtered result consistent with the no-filter query (status = 'OTW').
    const otwContainersQuery = toDate
      ? and(
          eq(containers.companyId, companyId),
          lte(containers.importDate, toDate),
          or(
            eq(containers.status, "OTW"),
            and(eq(containers.status, "OFFLOADED"), sql`${containers.offloadDate} > ${toDate}`)
          )
        )
      : and(eq(containers.companyId, companyId), eq(containers.status, "OTW"));
    // Select only the columns needed for OTW value calculation — avoids schema-mismatch
    // 500s when new columns (e.g. locked_rate, fx_rate_confirmed) are in the Drizzle
    // schema but haven't been migrated to production yet.
    const otwContainers = await db
      .select({
        grandTotal: containers.grandTotal,
        itemsTotal: containers.itemsTotal,
      })
      .from(containers)
      .where(otwContainersQuery)
      .execute();

    // A zero grandTotal (the DB default) falls through to itemsTotal.
    const stockOtwValue = sumMoney(
      otwContainers.map((container) => {
        const gTotal = toMoney(container.grandTotal);
        return gTotal.isZero() ? toMoney(container.itemsTotal) : gTotal;
      })
    ).toNumber();

    if (stockOtwValue > 0) {
      snp1.forUsTotal = plusMoney(snp1.forUsTotal, stockOtwValue);
      categoryTotals["asset_Stock OTW"] = stockOtwValue;
      forUsAccounts.push({
        name: "Stock On The Way",
        code: "STOCK_OTW",
        value: stockOtwValue,
        category: "Stock OTW",
      });
    }
  }

  // Rental Outstanding (Tenant Receivables) is computed in
  // ./netProfitRentalSection, which returns the two figures rather than
  // reaching into these accumulators.
  const rental = await computeRentalOutstanding(companyId, toDate, currentCfaRate, businessToday);
  if (rental.prepaidRent > 0.005) {
    const val = rental.prepaidRent;
    snp1.forUsTotal = round2(plusMoney(snp1.forUsTotal, val));
    categoryTotals["asset_Prepaid Rent"] = plusMoney(categoryTotals["asset_Prepaid Rent"] || 0, val);
    forUsAccounts.push({ name: "Prepaid Rent", code: "PREPAID_RENT", value: val, category: "Prepaid Rent" });
  }
  if (rental.rentPayable > 0.005) {
    const val = rental.rentPayable;
    snp1.onUsTotal = round2(plusMoney(snp1.onUsTotal, val));
    categoryTotals["liability_Rent Payable"] = plusMoney(categoryTotals["liability_Rent Payable"] || 0, val);
    onUsAccounts.push({ name: "Rent Payable", code: "RENT_PAYABLE", value: val, category: "Rent Payable" });
  }

  // Build breakdowns from category totals (with rounding)
  for (const [key, value] of Object.entries(categoryTotals)) {
    if (value === 0) continue;
    const roundedValue = round2(value);

    if (key.startsWith("asset_")) {
      forUsBreakdown.push({ name: key.replace("asset_", ""), value: roundedValue });
    } else if (key.startsWith("liability_")) {
      onUsBreakdown.push({ name: key.replace("liability_", ""), value: roundedValue });
    } else if (key.startsWith("exp_")) {
      expensesBreakdown.push({ name: key.replace("exp_", ""), value: roundedValue });
    } else if (key.startsWith("income_")) {
      incomeBreakdown.push({ name: key.replace("income_", ""), value: roundedValue });
    }
  }

  // Round individual account values
  forUsAccounts.forEach((acc) => (acc.value = round2(acc.value)));
  onUsAccounts.forEach((acc) => (acc.value = round2(acc.value)));
  expensesAccounts.forEach((acc) => (acc.value = round2(acc.value)));
  incomeAccounts.forEach((acc) => (acc.value = round2(acc.value)));

  // Sort breakdowns by value (highest first)
  forUsBreakdown.sort((a, b) => b.value - a.value);
  onUsBreakdown.sort((a, b) => b.value - a.value);
  expensesBreakdown.sort((a, b) => b.value - a.value);
  incomeBreakdown.sort((a, b) => b.value - a.value);

  // Sort individual account arrays by value (highest first)
  forUsAccounts.sort((a, b) => b.value - a.value);
  onUsAccounts.sort((a, b) => b.value - a.value);
  expensesAccounts.sort((a, b) => b.value - a.value);
  incomeAccounts.sort((a, b) => b.value - a.value);

  // ============ FINAL CALCULATIONS ============

  // Round all totals to prevent floating point noise
  snp1.forUsTotal = round2(snp1.forUsTotal);
  snp1.onUsTotal = round2(snp1.onUsTotal);
  snp1.incomeTotal = round2(snp1.incomeTotal);
  snp1.expensesTotal = round2(snp1.expensesTotal);
  return { isSpCompany };
}
