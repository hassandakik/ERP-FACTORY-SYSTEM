import { describe, expect, it } from "vitest";
import {
  buildFactoryWalletRevaluationEntries,
  planFactoryWalletRevaluation,
} from "../server/services/factory/factory-fx-wallet-revaluation-plan/factoryFxWalletRevaluationPlan";
import { replayFxAgentWallet } from "../server/services/factory/fxAgentWalletState";
import { toMoney } from "../server/lib/money";

const date = "2026-11-30";
const state = replayFxAgentWallet("232736.36", [
  { kind: "USD_TO_EUR", sourceAmount: "232736.36", targetAmount: "208640.004303", sourceBookUsd: "232736.36" },
  { kind: "EUR_SETTLEMENT", sourceAmount: "121561", targetAmount: "121609.30", sourceBookUsd: "135600.383793" },
]);
const baseline = {
  state,
  postedUsd: "97135.96",
  preciseUsd: "97135.976206",
  roundingOnly: true,
  date,
  rateUsdPerEur: "1.12",
  revaluations: [],
};

describe("Factory EUR wallet USD-only revaluation", () => {
  it("uses actual posted cents and preserves the exact native quantity", () => {
    expect(planFactoryWalletRevaluation(baseline)).toEqual({
      currentUsd: "97528.48",
      adjustmentUsd: "392.52",
      retireVoucherId: null,
      changed: true,
    });
    expect(state.eur).toBe("87079.004303");
  });

  it("replaces the same-day journal for 1.12 -> 1.13 -> 1.12 without stacking", () => {
    const at112 = {
      ...baseline,
      postedUsd: "97528.48",
      preciseUsd: "97528.496206",
      revaluations: [{ voucherId: 10, date, adjustmentUsd: "392.52" }],
    };
    expect(planFactoryWalletRevaluation(at112).changed).toBe(false);
    expect(planFactoryWalletRevaluation({ ...at112, rateUsdPerEur: "1.13" })).toEqual({
      currentUsd: "98399.27",
      adjustmentUsd: "1263.31",
      retireVoucherId: 10,
      changed: true,
    });
    expect(
      planFactoryWalletRevaluation({
        ...at112,
        postedUsd: "98399.27",
        preciseUsd: "98399.286206",
        revaluations: [{ voucherId: 11, date, adjustmentUsd: "1263.31" }],
      })
    ).toEqual({ currentUsd: "97528.48", adjustmentUsd: "392.52", retireVoucherId: 11, changed: true });
    expect(state.eur).toBe("87079.004303");
  });

  it("retires today's extra adjustment when returning to yesterday's rate, without touching yesterday", () => {
    const old = { voucherId: 20, date: "2026-11-29", adjustmentUsd: "392.52" };
    const raised = {
      ...baseline,
      postedUsd: "97528.48",
      preciseUsd: "97528.496206",
      rateUsdPerEur: "1.13",
      revaluations: [old],
    };
    expect(planFactoryWalletRevaluation(raised)).toMatchObject({ adjustmentUsd: "870.79", retireVoucherId: null });
    expect(
      planFactoryWalletRevaluation({
        ...raised,
        rateUsdPerEur: "1.12",
        postedUsd: "98399.27",
        preciseUsd: "98399.286206",
        revaluations: [old, { voucherId: 21, date, adjustmentUsd: "870.79" }],
      })
    ).toEqual({ currentUsd: "97528.48", adjustmentUsd: "0.00", retireVoucherId: 21, changed: true });
  });

  it("releases the prior valuation when the final EUR is settled", () => {
    const empty = { usd: "0", eur: "0", eurBookUsd: "0", totalBookUsd: "0" };
    expect(
      planFactoryWalletRevaluation({
        ...baseline,
        state: empty,
        postedUsd: "392.52",
        preciseUsd: "392.52",
        revaluations: [{ voucherId: 20, date: "2026-11-29", adjustmentUsd: "392.52" }],
      })
    ).toMatchObject({ currentUsd: "0.00", adjustmentUsd: "-392.52", retireVoucherId: null });
  });

  it("rejects genuine drift, unproved rounding and duplicate same-day journals", () => {
    expect(() => planFactoryWalletRevaluation({ ...baseline, preciseUsd: "97000" })).toThrow(/reconcile/);
    expect(() => planFactoryWalletRevaluation({ ...baseline, roundingOnly: false })).toThrow(/reconcile/);
    expect(() =>
      planFactoryWalletRevaluation({
        ...baseline,
        revaluations: [
          { voucherId: 1, date, adjustmentUsd: "0" },
          { voucherId: 2, date, adjustmentUsd: "0" },
        ],
      })
    ).toThrow(/Multiple/);
    expect(() => planFactoryWalletRevaluation({ ...baseline, rateUsdPerEur: "0" })).toThrow(/positive/);
  });

  it("constructs balanced gain and loss journals with zero EUR on both native sides", () => {
    for (const amount of ["392.52", "-870.79"]) {
      const lines = buildFactoryWalletRevaluationEntries({
        walletLedgerId: 1028,
        fxLedgerId: 99,
        adjustmentUsd: amount,
        rateUsdPerEur: "1.12",
      });
      expect(lines[0]).toMatchObject({
        transactionCurrency: "EUR",
        transactionDebitAmount: "0",
        transactionCreditAmount: "0",
        rateConvention: "BASE_ONLY_REVALUATION",
      });
      expect(lines[1].transactionCurrency).toBe("USD");
      expect(
        lines
          .reduce((sum, line) => sum.plus(line.debitAmount ?? "0").minus(line.creditAmount ?? "0"), toMoney(0))
          .isZero()
      ).toBe(true);
    }
    expect(
      buildFactoryWalletRevaluationEntries({
        walletLedgerId: 1028,
        fxLedgerId: 99,
        adjustmentUsd: "0",
        rateUsdPerEur: "1.12",
      })
    ).toEqual([]);
  });
});
