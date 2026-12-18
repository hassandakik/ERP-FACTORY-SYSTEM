import { describe, expect, it } from "vitest";
import { toMoney } from "../server/lib/money";
import {
  buildFxWalletReportLedgerBases,
  reconcileFxWalletReport,
} from "../server/services/factory/fxAgentNetPositionBasis";
import { replayFxAgentWallet, walletCurrentUsd } from "../server/services/factory/fxAgentWalletState";
import { defined } from "@shared/defined";

const walletId = 1028;
const usdAccountId = 4370;
const accounts = [
  { id: walletId, accountType: "Liability", openingBalance: "0", openingBalanceSide: null },
  { id: usdAccountId, accountType: "Loans", openingBalance: "0", openingBalanceSide: null },
];
const walletState = replayFxAgentWallet("232736.36", [
  { kind: "USD_TO_EUR", sourceAmount: "232736.36", targetAmount: "208640.004303", sourceBookUsd: "232736.36" },
  { kind: "EUR_SETTLEMENT", sourceAmount: "121561", targetAmount: "121609.30", sourceBookUsd: "135600.383793" },
]);

// Synthetic per-line breakdown reproduces the verified aggregate balances;
// each precise base credit rounds to its actual posted cent amount.
const entries = [
  { ledgerAccountId: walletId, debitAmount: "862125.00", creditAmount: "0" },
  ...["99.996000", "99.996000", "99.996000", "99.995794"].map((baseCreditAmount) => ({
    ledgerAccountId: walletId,
    debitAmount: "0",
    creditAmount: "100.00",
    baseCreditAmount,
  })),
  { ledgerAccountId: walletId, debitAmount: "0", creditAmount: "764589.04" },
  { ledgerAccountId: usdAccountId, debitAmount: "60000", creditAmount: "0" },
];

function reportBasis() {
  return defined(
    buildFxWalletReportLedgerBases(accounts, new Set([walletId]), entries, () => true).get(walletId),
    "wallet ledger basis"
  );
}

function snapshot(rate = "1.12") {
  return { state: walletState, synchronized: true, currentUsd: walletCurrentUsd(walletState, rate) };
}

describe("Factory Net Position wallet reconciliation precision", () => {
  it("accepts proven cumulative rounding while retaining the independent cent guard", () => {
    const basis = reportBasis();
    expect(basis.postedUsd.toFixed(2)).toBe("97135.96");
    expect(basis.preciseUsd.toFixed(6)).toBe("97135.976206");
    expect(walletState.totalBookUsd).toBe("97135.976207");
    expect(walletState.eur).toBe("87079.004303");
    expect(basis.postedUsd.minus(walletState.totalBookUsd).abs().gt("0.01")).toBe(true);
    expect(basis.roundingOnly).toBe(true);

    const result = reconcileFxWalletReport(basis, snapshot());
    expect(result.matching).toBe(true);
    expect(result.change?.toFixed(2)).toBe("392.52");
    // The displayed FX gain is added once, to the original posted cents.
    expect(basis.postedUsd.plus(defined(result.change, "result.change")).toFixed(2)).toBe("97528.48");
  });

  it("reconciles the original wallet separately from the posted revaluation", () => {
    const basis = reportBasis();
    const booked = {
      ...basis,
      postedUsd: basis.postedUsd.plus("392.52"),
      preciseUsd: basis.preciseUsd.plus("392.52"),
    };
    const result = reconcileFxWalletReport(booked, { ...snapshot(), postedRevaluationUsd: "392.52" });
    expect(result.matching).toBe(true);
    expect(result.change?.toFixed(2)).toBe("0.00");
    expect(reconcileFxWalletReport(booked, snapshot()).matching).toBe(false);
  });

  it("uses a different saved EUR rate without changing the wallet's historical basis", () => {
    const basis = reportBasis();
    const result = reconcileFxWalletReport(basis, snapshot("1.10"));
    expect(result.matching).toBe(true);
    expect(result.change?.toFixed(2)).toBe("-1349.06");
    expect(basis.postedUsd.plus(defined(result.change, "result.change")).toFixed(2)).toBe("95786.90");
    expect(basis.preciseUsd.toFixed(6)).toBe("97135.976206");
  });

  it("refuses a genuine precision mismatch or an independently unsynchronized wallet", () => {
    const basis = reportBasis();
    const drift = { ...basis, preciseUsd: basis.preciseUsd.plus("0.02") };
    expect(reconcileFxWalletReport(drift, snapshot())).toEqual({ matching: false, change: null });
    expect(reconcileFxWalletReport(basis, { ...snapshot(), synchronized: false })).toEqual({
      matching: false,
      change: null,
    });
  });

  it("does not accept a material non-rounding difference even if the precise basis matches", () => {
    const basis = defined(
      buildFxWalletReportLedgerBases(
        accounts,
        new Set([walletId]),
        [
          {
            ledgerAccountId: walletId,
            debitAmount: "97000",
            creditAmount: "0",
            baseDebitAmount: walletState.totalBookUsd,
          },
        ],
        () => true
      ).get(walletId),
      "wallet ledger basis"
    );
    expect(basis.roundingOnly).toBe(false);
    expect(reconcileFxWalletReport(basis, snapshot())).toEqual({ matching: false, change: null });
  });

  it("preserves the missing-rate warning path even when the wallet reconciles", () => {
    expect(reconcileFxWalletReport(reportBasis(), { ...snapshot(), currentUsd: null })).toEqual({
      matching: true,
      change: null,
    });
  });

  it("scopes the exact basis to activated wallet accounts and the same eligible report lines", () => {
    const bases = buildFxWalletReportLedgerBases(
      accounts,
      new Set([walletId]),
      [...entries, { ledgerAccountId: walletId, debitAmount: "500", creditAmount: "0", excluded: true }],
      (line) => !("excluded" in line)
    );
    expect(bases.has(usdAccountId)).toBe(false);
    expect(bases.get(walletId)?.postedUsd.toFixed(2)).toBe("97135.96");
    expect(bases.get(walletId)?.preciseUsd.toFixed(6)).toBe("97135.976206");
  });

  it("uses normal opening signs and falls back to legacy posted amounts when base metadata is absent", () => {
    const bases = buildFxWalletReportLedgerBases(
      [
        { id: 1, accountType: "Liability", openingBalance: "30", openingBalanceSide: null },
        { id: 2, accountType: "Liability", openingBalance: "10", openingBalanceSide: "Dr" },
      ],
      new Set([1, 2]),
      [{ ledgerAccountId: 1, debitAmount: "50", creditAmount: "0", baseDebitAmount: null }],
      () => true
    );
    expect(bases.get(1)?.preciseUsd.eq(toMoney(20))).toBe(true);
    expect(bases.get(1)?.postedUsd.eq(toMoney(20))).toBe(true);
    expect(bases.get(2)?.preciseUsd.eq(toMoney(10))).toBe(true);
  });
});
