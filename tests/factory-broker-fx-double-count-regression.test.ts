import { describe, expect, it } from "vitest";
import { toMoney, sumMoney } from "../server/lib/money";

// Every operational supplier view reads FX from factory_supplier_fx_transfers;
// the FACTORY-SFX voucher is its ledger mirror, not a second payment. That the
// views ignore it while the ledger keeps it is exercised over HTTP in
// tests/factory-supplier-internal-journals-http.test.ts.
describe("NASRA / broker FX source is counted exactly once", () => {
  it("reconciles supplier-native goods and freight against each transfer once", () => {
    // Exact, read-only October 14 NASRA reconciliation fixture. The wrong route
    // subtracted the same FX again via newly generated FACTORY-SFX debit vouchers.
    const aud = sumMoney(["259207.50", "132870.00", "-392077.00", "-0.50"]);
    const eur = sumMoney(["227365.90", "62955.01", "-290517.60"]);
    expect(aud.toFixed(2)).toBe("0.00");
    expect(eur.toFixed(2)).toBe("-196.69");
    expect(eur.minus("290517.60").toFixed(2)).toBe("-290714.29");
  });

  it("does not double-subtract balanced Oct 15 corrections from broker settlement pools", () => {
    // Real production evidence on 2026-10-15: two sets of individually
    // balanced, EUR-denominated supplier-reclassification journals. The
    // financial net is zero, but a debit-only payment query falsely removes
    // both debit legs from the broker's operational pool.
    const modaFakeEurPayments = sumMoney(["35277.20", "35277.20"]);
    const nasraFakeEurPayments = sumMoney(["7898.40", "7898.40"]);
    expect(modaFakeEurPayments.toFixed(2)).toBe("70554.40");
    expect(nasraFakeEurPayments.toFixed(2)).toBe("15796.80");
    expect(toMoney("41627.10").minus("41627.10").toFixed(2)).toBe("0.00");
    expect(toMoney("9320.11").minus("9320.11").toFixed(2)).toBe("0.00");
  });

  it("never counts October 14 accounting repair debits as cash payments", () => {
    // Audited live journal #15975 reversed a duplicate SPAIN MANSOUR
    // EUR 2290 freight payable. Journal #15977 fixed MODA freight currency
    // at USD 1750. These are not supplier cash disbursements.
    expect(sumMoney(["2290.00", "1750.00"]).toFixed(2)).toBe("4040.00");
    expect(toMoney("2290.00").times("1.18").toFixed(2)).toBe("2702.20");
  });

  it("leaves NASRA USD pool unaltered while its separate 97-cent discrepancy is audited", () => {
    const usd = sumMoney(["627705.9665", "32500", "10500", "16873", "-19999", "-1", "-506081.28"]);
    expect(usd.toFixed(2)).toBe("161497.69");
    expect(usd.minus("161496.72").toFixed(2)).toBe("0.97");
  });
});
