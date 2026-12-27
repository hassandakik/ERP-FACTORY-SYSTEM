/**
 * Audit item 4.5: moving the rate readers onto one exchange-rate service must
 * not change a single rate or amount.
 *
 * fx-rate-store-amounts.snapshot.json was recorded from the readers as they
 * were BEFORE the move (FX_SNAPSHOT_WRITE=1 rewrites it). Every reader below is
 * called the same way after the move, for every currency, date and amount of
 * the fixture, and must give exactly the recorded result.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { configRate } from "../server/services/factory/fx-agent-wallet/fxAgentWalletHelpers";
import { getLatestCfaPerUsd } from "../server/services/accounting/cash-bank-translation-rates/latestCfaPerUsd";
import {
  datedMonetaryRateTx,
  translateMonetaryAmount,
} from "../server/services/accounting/monetary-fx/monetaryFxRates";
import {
  findFactoryFxRateOnOrBefore,
  recordedFactoryFxRateForDate,
  storedFactoryFxRateOnOrBefore,
} from "../server/services/factory/factoryFxRateOnDate";
import { recordedRentalPaymentRate } from "../server/services/rental/rentalPaymentRate";
import { runWithDatabaseMaintenanceScope } from "../server/services/security/databaseScopeRuntimeContext";
import {
  FX_AMOUNTS,
  FX_DATES,
  cleanupFxRateStoreFixture,
  seedFxRateStoreFixture,
  type FxRateStoreFixture,
} from "./helpers/fxRateStoreFixture";

const SNAPSHOT = path.join(__dirname, "fx-rate-store-amounts.snapshot.json");
const ERP_CURRENCIES = ["CFA", "XOF", "EUR", "ZMW", "USD", "GBP"];
const FACTORY_CURRENCIES = ["CFA", "EUR", "ZMW", "USD", "GBP"];

let fixture: FxRateStoreFixture;

const asMaintenance = <T>(work: () => Promise<T>) => runWithDatabaseMaintenanceScope("fx-rate-store-test", work);

async function outcome<T>(work: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await work();
  } catch (error) {
    return { error: (error as { code?: string }).code ?? (error as Error).message };
  }
}

/** Every reader result for the fixture, keyed so a difference names the reader, currency and date. */
async function readAll(): Promise<Record<string, unknown>> {
  const { erpCompanyId: erp, factoryCompanyId: factory } = fixture;
  const out: Record<string, unknown> = {};
  for (const date of FX_DATES) {
    out[`latestCfaPerUsd:${date}`] = String(await asMaintenance(() => getLatestCfaPerUsd(erp, date)));
    out[`configRate:EUR:${date}`] = await asMaintenance(() => configRate(factory, date));
    for (const currency of ERP_CURRENCIES) {
      const rate = await outcome(() =>
        asMaintenance(() => db.transaction((tx) => datedMonetaryRateTx(tx, erp, currency, date)))
      );
      const key = `${currency}:${date}`;
      out[`monetary:${key}`] =
        rate && "rateId" in rate ? { ...rate, rateId: rate.rateId === null ? null : "id" } : rate;
      if (rate && "rateBasePerUnit" in rate) {
        out[`monetaryUsd:${key}`] = FX_AMOUNTS.map((amount) => translateMonetaryAmount(amount, rate));
      }
      out[`rental:${key}`] = await outcome(() => asMaintenance(() => recordedRentalPaymentRate(erp, currency, date)));
    }
    for (const currency of FACTORY_CURRENCIES) {
      const key = `${currency}:${date}`;
      out[`factoryConfirmed:${key}`] = await asMaintenance(() =>
        findFactoryFxRateOnOrBefore(db, factory, currency, date)
      );
      out[`factoryStoredAny:${key}`] = await asMaintenance(() =>
        storedFactoryFxRateOnOrBefore(db, factory, currency, date)
      );
      out[`factoryStoredManual:${key}`] = await asMaintenance(() =>
        storedFactoryFxRateOnOrBefore(db, factory, currency, date, "manual")
      );
      out[`factoryRecordedExact:${key}`] = await asMaintenance(() =>
        recordedFactoryFxRateForDate(db, factory, currency, date)
      );
    }
  }
  return out;
}

describe("exchange-rate readers keep every rate and amount (audit 4.5)", () => {
  beforeAll(async () => {
    fixture = await seedFxRateStoreFixture();
  });
  afterAll(async () => {
    await cleanupFxRateStoreFixture();
  });

  it("matches the snapshot recorded before the readers moved onto the rate service", async () => {
    const actual = JSON.parse(JSON.stringify(await readAll()));
    if (process.env.FX_SNAPSHOT_WRITE === "1") writeFileSync(SNAPSHOT, JSON.stringify(actual, null, 2) + "\n");
    const recorded = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
    expect(Object.keys(actual).length).toBeGreaterThan(250);
    expect(actual).toEqual(recorded);
  });
});
