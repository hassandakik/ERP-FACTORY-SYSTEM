/**
 * Multi-currency legacy safety against PostgreSQL, one rolled-back company per
 * test. Resolved USD and CFA vouchers keep separate native buckets beside one
 * historical USD base, the Net Position currency summary reports that
 * provenance with historical values locked, and account statements return the
 * same currency summary. A legacy CFA line without a historical base (written
 * with triggers suspended, as pre-migration rows were) is never guessed: the
 * cash/bank revaluation marks the account provisional with no current value,
 * statements turn provisional, readiness reports it, and the aggregated
 * financial reports answer 409 until it is resolved. Openings in a foreign
 * currency without a base amount block the same way.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { getCashBankRevaluation } from "../server/services/accounting/cash-bank-revaluation/cashBankRevaluationService";

async function books(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
  const account = (code: string, type: string) =>
    w.one(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, $3)
       RETURNING id`,
      [w.companyId, `${w.tag}${code}`, type]
    );
  const cash = await account("CASH", "Cash");
  const income = await account("SALES", "Income");
  const receipt = async (number: string, currency: string, rate: string | null, amount: string) => {
    const id = await w.one(
      `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, currency, exchange_rate)
       VALUES ($1, 'Receipt', $2, '2026-03-01', $3, $4, $5) RETURNING id`,
      [w.companyId, `${w.tag}${number}`, amount, currency, rate]
    );
    await w.q(
      `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, $3, $5, 0), ($1, $2, $4, 0, $5)`,
      [w.companyId, id, cash, income, amount]
    );
    return id;
  };
  await receipt("USD", "USD", null, "100");
  // 600,000 CFA at 600 CFA per USD: the native amount stays, the base is 1,000 USD.
  await receipt("CFA", "CFA", "600", "600000");
  return { cash, income, receipt };
}

/** A pre-migration line: the normalization triggers are suspended while it is written. */
async function legacy<T>(w: FactoryWorld, write: () => Promise<T>): Promise<T> {
  await w.q(`SET LOCAL session_replication_role = replica`);
  try {
    return await write();
  } finally {
    await w.q(`SET LOCAL session_replication_role = origin`);
  }
}

describe("multi-currency legacy safety", () => {
  it("keeps native buckets separate under one locked historical base", () =>
    withFactoryWorld(async (w) => {
      const { cash } = await books(w);
      const netPosition = await w.agent.get("/api/stats/net-profit");
      expect(netPosition.status, netPosition.text).toBe(200);
      expect(netPosition.body.currency).toMatchObject({
        rateConvention: "TRANSACTION_PER_BASE",
        nativeDebitByCurrency: { CFA: "600000.000000" },
        historicalBaseDebitTotal: "1100.000000",
        unresolvedLegacyEntryCount: 0,
        totalsProvisional: false,
        historicalValuesLocked: true,
      });

      const statement = await w.agent.get(`/api/accounts/ledger/${cash}/transactions`);
      expect(statement.status, statement.text).toBe(200);
      expect(statement.body.currencySummary).toMatchObject({
        nativeDebitByCurrency: { USD: "100.000000", CFA: "600000.000000" },
        historicalBaseDebitTotal: "1100.000000",
        unresolvedEntryCount: 0,
        totalsProvisional: false,
      });

      const revaluation = await getCashBankRevaluation(w.companyId);
      expect(revaluation.accounts.find((row) => row.id === cash)).toMatchObject({
        nativeBalancesByCurrency: { USD: "100.000000", CFA: "600000.000000" },
        historicalBaseBalance: "1100.000000",
        unresolvedLegacyEntryCount: 0,
      });
    }));

  it("never guesses a legacy CFA line: provisional, reported, and blocking aggregated reports", () =>
    withFactoryWorld(async (w) => {
      const { cash, income } = await books(w);
      await legacy(w, async () => {
        const voucher = await w.one(
          `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, currency, exchange_rate)
           VALUES ($1, 'Receipt', $2, '2026-03-02', 300000, 'CFA', '600') RETURNING id`,
          [w.companyId, `${w.tag}LEGACY`]
        );
        await w.q(
          `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
           VALUES ($1, $2, $3, 300000, 0), ($1, $2, $4, 0, 300000)`,
          [w.companyId, voucher, cash, income]
        );
      });

      const revaluation = await getCashBankRevaluation(w.companyId);
      expect(revaluation.accounts.find((row) => row.id === cash)).toMatchObject({
        nativeBalancesByCurrency: { USD: "100.000000", CFA: "600000.000000" },
        historicalBaseBalance: "1100.000000",
        unresolvedLegacyEntryCount: 1,
        unresolvedLegacyNetRaw: "300000.000000",
        totalsProvisional: true,
        currentTranslatedBaseBalance: null,
        translationDifference: null,
      });

      const statement = await w.agent.get(`/api/accounts/ledger/${cash}/transactions`);
      expect(statement.body.currencySummary).toMatchObject({ unresolvedEntryCount: 1, totalsProvisional: true });

      const readiness = await w.agent.get("/api/accounts/multi-currency/readiness");
      expect(readiness.body).toMatchObject({ ready: false, unresolvedEntryCount: 2, unresolvedVoucherCount: 1 });
      for (const url of ["/api/stats/net-profit", "/api/stats/net-position-excel"]) {
        const blocked = await w.agent.get(url);
        expect([blocked.status, blocked.body.code], url).toEqual([409, "HISTORICAL_CURRENCY_DATA_UNRESOLVED"]);
      }
      // A single account's statement is not an aggregated report and stays readable.
      expect(statement.status).toBe(200);
    }));

  it("blocks on foreign-currency openings without a historical base", () =>
    withFactoryWorld(async (w) => {
      await books(w);
      await legacy(w, () =>
        w.q(
          `INSERT INTO customers (company_id, code, legal_name, opening_balance, opening_balance_side,
             opening_balance_currency, opening_balance_base_amount)
           VALUES ($1, $2, 'CFA opening', 60000, 'Dr', 'CFA', NULL)`,
          [w.companyId, `${w.tag}OPEN`]
        )
      );
      const readiness = await w.agent.get("/api/accounts/multi-currency/readiness");
      expect(readiness.body).toMatchObject({
        ready: false,
        unresolvedEntryCount: 0,
        unresolvedCustomerOpeningCount: 1,
      });
      expect((await w.agent.get("/api/stats/net-profit")).status).toBe(409);
    }));

  it("refuses another company's account statement", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD')
         RETURNING id`,
        [`${w.tag}O`]
      );
      const foreign = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Foreign cash', 'Cash')
         RETURNING id`,
        [other, `${w.tag}FC`]
      );
      const res = await w.agent.get(`/api/accounts/ledger/${foreign}/transactions`);
      expect([res.status, res.body.message]).toEqual([403, "No access to this account's company"]);
    }));
});
