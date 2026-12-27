/**
 * Audit item 4.5: the one exchange-rate service against the real database.
 *
 *   - fx_rate_quotes presents both rate tables with the stored value unchanged
 *     and an explicit direction;
 *   - convertToUsd gives exactly the amount each store's own arithmetic gave
 *     (ERP divides by units-per-USD, Factory multiplies by USD-per-unit);
 *   - the per-currency rate tables moved onto the service equal the queries
 *     they replaced (kept here verbatim as the "before").
 */
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import { loadNetPositionConfigFx } from "../server/services/factory/employee-pos/netPositionLedgerBalancesLoadNetPositionConfigFx";
import { netPositionRecordedThrough } from "../server/services/factory/netPositionAsOf";
import {
  datedMonetaryRateTx,
  translateMonetaryAmount,
} from "../server/services/accounting/monetary-fx/monetaryFxRates";
import { confirmedFactoryQuote, latestQuote, latestQuotePerCurrency } from "../server/services/fx/exchangeRateService";
import { convertFromUsd, convertToUsd, documentQuote, unitsPerUsd, usdPerUnit } from "../server/services/fx/fxQuote";
import { runWithDatabaseMaintenanceScope } from "../server/services/security/databaseScopeRuntimeContext";
import {
  FX_AMOUNTS,
  FX_DATES,
  cleanupFxRateStoreFixture,
  seedFxRateStoreFixture,
  type FxRateStoreFixture,
} from "./helpers/fxRateStoreFixture";

let fixture: FxRateStoreFixture;
const asMaintenance = <T>(work: () => Promise<T>) => runWithDatabaseMaintenanceScope("fx-rate-service-test", work);

describe("one exchange-rate store (audit 4.5)", () => {
  beforeAll(async () => {
    fixture = await seedFxRateStoreFixture();
  });
  afterAll(async () => {
    await cleanupFxRateStoreFixture();
  });

  it("presents every company and factory rate once, value unchanged, with its direction", async () => {
    const { rows } = await pool.query(
      `SELECT store, currency, quoted_currency, direction, stored_rate::text AS rate, source
         FROM fx_rate_quotes WHERE company_id = ANY($1) ORDER BY store, effective_date, rate_id`,
      [[fixture.erpCompanyId, fixture.factoryCompanyId]]
    );
    expect(rows.filter((r) => r.store === "company")).toHaveLength(7);
    expect(rows.filter((r) => r.store === "factory")).toHaveLength(8);
    expect(rows).toContainEqual({
      store: "company",
      currency: "CFA",
      quoted_currency: "XOF",
      direction: "UNITS_PER_USD",
      rate: "610.250000",
      source: "company",
    });
    expect(rows).toContainEqual({
      store: "company",
      currency: "EUR",
      quoted_currency: "EUR",
      direction: "USD_PER_UNIT",
      rate: "1.085000",
      source: "company",
    });
    expect(rows).toContainEqual({
      store: "factory",
      currency: "CFA",
      quoted_currency: "CFA",
      direction: "USD_PER_UNIT",
      rate: "0.00166667",
      source: "manual",
    });
  });

  it("converts ERP amounts exactly as the monetary resolver translated them", async () => {
    let compared = 0;
    for (const date of FX_DATES) {
      for (const currency of ["CFA", "EUR", "ZMW"]) {
        const rate = await asMaintenance(() =>
          db.transaction((tx) => datedMonetaryRateTx(tx, fixture.erpCompanyId, currency, date))
        );
        const quote = await asMaintenance(() =>
          latestQuote(db, { companyId: fixture.erpCompanyId, store: "company", currency, onOrBefore: date })
        );
        expect(Boolean(rate)).toBe(Boolean(quote));
        if (!rate || !quote) continue;
        expect(unitsPerUsd(quote)).toBe(rate.rateUnitPerBase);
        expect(usdPerUnit(quote)).toBe(rate.rateBasePerUnit);
        for (const amount of FX_AMOUNTS) {
          expect(convertToUsd(amount, quote)).toBe(translateMonetaryAmount(amount, rate));
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(40);
  });

  it("converts Factory amounts exactly as amount x USD-per-unit did", async () => {
    let compared = 0;
    for (const date of FX_DATES) {
      for (const currency of ["CFA", "EUR", "ZMW"]) {
        const quote = await asMaintenance(() => confirmedFactoryQuote(db, fixture.factoryCompanyId, currency, date));
        if (!quote) continue;
        expect(quote.direction).toBe("USD_PER_UNIT");
        for (const amount of FX_AMOUNTS) {
          const before = new Decimal(amount).times(quote.storedRate).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
          expect(convertToUsd(amount, quote)).toBe(before.toFixed(6));
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(40);
  });

  it("reads a document's own rate with the same convention, in either direction", () => {
    const voucher = documentQuote("XOF", "605.5", "UNITS_PER_USD", "2026-03-02");
    expect(voucher.currency).toBe("CFA");
    expect(convertToUsd("123456.789", voucher)).toBe("203.892302");
    expect(convertFromUsd("203.892302", voucher, 2)).toBe("123456.79");
    const container = documentQuote("EUR", "1.115", "USD_PER_UNIT");
    expect(convertToUsd("1000", container, 2)).toBe("1115.00");
    expect(unitsPerUsd(container, 6)).toBe("0.896861");
    expect(() => documentQuote("EUR", "0", "USD_PER_UNIT")).toThrow(/positive/);
  });

  it("gives the same per-currency rate tables as the queries they replaced", async () => {
    const factory = fixture.factoryCompanyId;
    // Before: loadSuppliersWithBalancesData (manual, latest per currency, any date).
    const supplierBefore = await asMaintenance(() =>
      db.execute(sql`
        SELECT DISTINCT ON (currency_code) currency_code, rate_to_usd
        FROM factory_fx_rates
        WHERE company_id = ${factory} AND source = 'manual'
        ORDER BY currency_code, effective_date DESC`)
    );
    const supplierAfter = await asMaintenance(() =>
      latestQuotePerCurrency(db, { companyId: factory, store: "factory", sources: ["manual"] })
    );
    expect(Object.fromEntries(supplierAfter.map((q) => [q.quotedCurrency, Number(q.storedRate)]))).toEqual(
      Object.fromEntries(supplierBefore.rows.map((r) => [r.currency_code, Number(r.rate_to_usd)]))
    );

    // Rates recorded ten days after they apply, so the historical recorded-through cut-off matters.
    await pool.query(
      `UPDATE factory_fx_rates SET created_at = effective_date + INTERVAL '10 days' WHERE company_id = $1`,
      [factory]
    );
    for (const asOf of FX_DATES) {
      for (const isHistorical of [false, true]) {
        const scope = { asOf, businessToday: "2027-06-30", timeZone: "Africa/Abidjan", isHistorical };
        const asOfContext = { ...scope, historyBasis: "known-at-cutoff" as const };
        // Before: loadNetPositionConfigFx (manual, latest per currency dated on or before asOf).
        const before = await asMaintenance(() =>
          db.execute(sql`
            SELECT DISTINCT ON (currency_code) currency_code, rate_to_usd
            FROM factory_fx_rates
            WHERE company_id = ${factory} AND source = 'manual' AND effective_date <= ${asOf}::date
              ${isHistorical ? sql`AND ${netPositionRecordedThrough(sql`created_at`, asOfContext, "utc-naive-timestamp")}` : sql``}
            ORDER BY currency_code, effective_date DESC, created_at DESC, id DESC`)
        );
        const { configFxRates } = await asMaintenance(() =>
          loadNetPositionConfigFx({ companyId: factory, asOf, asOfContext })
        );
        expect(configFxRates).toEqual(
          Object.fromEntries(before.rows.map((r) => [String(r.currency_code), Number(r.rate_to_usd)]))
        );
      }
    }

    // Before: statsNetProfit (latest USD->CFA exact pair, any date) = 650, the future-dated row.
    const cfa = await asMaintenance(() =>
      latestQuote(db, {
        companyId: fixture.erpCompanyId,
        store: "company",
        quotedCurrency: "CFA",
        direction: "UNITS_PER_USD",
      })
    );
    expect(cfa?.storedRate).toBe("650.000000");
  });
});
