// Extracted from ./groupConsolidationService.ts
import Decimal from "decimal.js";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { getHistoricalCurrencyReadiness } from "../historicalCurrencyReadiness";
import { loadBalanceRows, toPartyBalance, type BalanceRowKind } from "../balances/ledgerBalanceEngine";
import { financialStatementCategory } from "../unifiedAccountingFoundation";
import { loadCompanyIntercompanyAccounts } from "../../../helpers/groupIntercompany";
import { pairIntercompanyBalances, runWithGroupCompanyScope } from "../../../helpers/groupNetPosition";

export type FinancialClass =
  "asset" | "liability" | "equity" | "income" | "expense" | "cost_of_sales" | "party" | "unknown";

export interface ConsolidatedRow {
  companyId: number;
  companyName: string;
  companyCode: string;
  accountKind: BalanceRowKind;
  accountId: number | null;
  code: string | null;
  name: string;
  accountType: string | null;
  financialClass: FinancialClass;
  openingSideAssumed: boolean;
  bookedUsd: string;
  periodMovementUsd: string;
  eliminationUsd: string;
  adjustedUsd: string;
}

export interface ConsolidatedCompany {
  companyId: number;
  companyName: string;
  companyCode: string;
  companyType: string;
  baseCurrency: string;
  parentCompanyId: number | null;
  balances: number;
  historicalFxReady: boolean;
  unresolvedCurrencyCount: number;
}

type Company = Awaited<ReturnType<typeof storage.getAllCompanies>>[number];

export const decimal = (v: Decimal.Value) => new Decimal(v);

export const money = (v: Decimal) => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

function classify(kind: BalanceRowKind, type: string | null, code: string | null, signed: Decimal): FinancialClass {
  if (kind === "missingAccount" || kind === "unassigned") return "unknown";
  if (kind === "bank" || kind === "fixedAsset") return "asset";
  if (kind === "customer" || kind === "supplier" || kind === "factorySupplier" || kind === "employee")
    return signed.gte(0) ? "asset" : "liability";
  const category = financialStatementCategory({ code, accountType: type });
  return category === "party" ? (signed.gte(0) ? "asset" : "liability") : category;
}

export type ConsolidationMemberScope = <T>(
  companyId: number,
  allowedCompanyIds: ReadonlySet<number>,
  run: () => Promise<T>
) => Promise<T>;

export async function loadConsolidationMemberBalances(input: {
  asOfDate: string;
  fromDate: string;
  selectedCompanyIds: readonly number[];
  allowedCompanyIds: ReadonlySet<number>;
  /** Internal transaction-owned reporting adapter; never accepted from HTTP input. */
  withMemberScope?: ConsolidationMemberScope;
}) {
  const { asOfDate, fromDate } = input;
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const valid = (s: string) =>
    iso.test(s) &&
    !Number.isNaN(new Date(s + "T00:00:00Z").valueOf()) &&
    new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
  if (!valid(asOfDate) || !valid(fromDate) || fromDate > asOfDate)
    throw new Error("Consolidation period must contain two valid dates, fromDate <= asOfDate");
  const ids = [...new Set(input.selectedCompanyIds)];
  if (
    ids.length === 0 ||
    ids.length > 50 ||
    ids.some((id) => !Number.isSafeInteger(id) || id <= 0 || !input.allowedCompanyIds.has(id))
  )
    throw new Error("Select between 1 and 50 companies that you are authorized to view");
  const allCompanies = await storage.getAllCompanies();
  const allowed = allCompanies.filter((c) => input.allowedCompanyIds.has(c.id));
  const members = ids.map((id) => allowed.find((c) => c.id === id));
  if (members.some((m) => !m)) throw new Error("One selected company is not accessible");
  const companies = members as Company[];
  const badCurrency = companies.find((c) => (c.baseCurrency ?? "USD").trim().toUpperCase() !== "USD");
  if (badCurrency)
    throw new Error(
      `Cannot consolidate ${badCurrency.name}: USD functional currency required; translated group base not certified`
    );
  const rows: ConsolidatedRow[] = [];
  const origins: ConsolidatedCompany[] = [];
  const links: Awaited<ReturnType<typeof loadCompanyIntercompanyAccounts>> = [];
  // Serialize member reads. Every member independently re-roots its request
  // and PostgreSQL RLS contexts, never SELECTs sister-company private data
  // while executing under a different member's transaction scope.
  for (const c of companies) {
    const collected = await (input.withMemberScope ?? runWithGroupCompanyScope)(
      c.id,
      input.allowedCompanyIds,
      async () => {
        // The balance sheet includes period-close transfers into retained
        // earnings. Period P&L must exclude those *same* closing journals, using
        // the canonical engine's established excludeFiscalClose switch.
        const [balance, incomePeriod, ic, readiness] = await Promise.all([
          loadBalanceRows(db, { companyId: c.id, from: fromDate, asOf: asOfDate }),
          loadBalanceRows(db, { companyId: c.id, from: fromDate, asOf: asOfDate, excludeFiscalClose: true }),
          loadCompanyIntercompanyAccounts(c, companies, asOfDate, { includeExplicitLinks: true }),
          getHistoricalCurrencyReadiness(c.id, asOfDate),
        ]);
        return { balance, incomePeriod, ic, readiness };
      }
    );
    const pnlByKey = new Map(
      collected.incomePeriod.map((r) => [`${r.kind}:${r.id ?? "-"}`, r.periodDebit.minus(r.periodCredit)])
    );

    accumulateMemberBalances();
    links.push(...collected.ic);
    origins.push({
      companyId: c.id,
      companyName: c.name,
      companyCode: c.code,
      companyType: c.companyType,
      baseCurrency: c.baseCurrency ?? "USD",
      parentCompanyId: c.parentCompanyId ?? null,
      balances: collected.balance.length,
      historicalFxReady: collected.readiness.ready,
      unresolvedCurrencyCount:
        collected.readiness.unresolvedEntryCount +
        collected.readiness.unresolvedLedgerOpeningCount +
        collected.readiness.unresolvedBankOpeningCount +
        collected.readiness.unresolvedCustomerOpeningCount +
        collected.readiness.unresolvedSupplierOpeningCount +
        collected.readiness.unresolvedEmployeeOpeningCount +
        collected.readiness.unresolvedFixedAssetCount,
    });

    function accumulateMemberBalances() {
      for (const record of collected.balance) {
        const snapshot = toPartyBalance(record);
        const signed = decimal(snapshot.historicalBaseClosing);
        rows.push({
          companyId: c.id,
          companyName: c.name,
          companyCode: c.code,
          accountKind: record.kind,
          accountId: record.id,
          code: record.code,
          name: record.name,
          accountType: record.accountType,
          financialClass: classify(record.kind, record.accountType, record.code, signed),
          openingSideAssumed: record.openingSideAssumed,
          bookedUsd: money(signed),
          periodMovementUsd: money(pnlByKey.get(`${record.kind}:${record.id ?? "-"}`) ?? decimal(0)),
          eliminationUsd: "0.00",
          adjustedUsd: money(signed),
        });
      }
    }
  }
  const balanceByKey = new Map(
    rows
      .filter((r) => (r.accountKind === "ledger" || r.accountKind === "supplier") && r.accountId !== null)
      .map((r) => [
        r.accountKind === "supplier" ? `${r.companyId}:supplier:${r.accountId}` : `${r.companyId}:${r.accountId}`,
        r,
      ])
  );
  const paired = pairIntercompanyBalances(
    links.map((account) => ({ ...account, value: Number(account.balance) })),
    companies
  );
  return { asOfDate, fromDate, rows, origins, balanceByKey, paired };
}
