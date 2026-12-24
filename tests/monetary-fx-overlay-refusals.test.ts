import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  applyCurrentAccountsFxOverlay,
  applyCurrentBalanceSheetFxOverlay,
  applyCurrentCustomerFxOverlay,
  applyVerifiedMonetaryFxOverlay,
  monetaryReportRowKey,
  reportRowMatchesBook,
  type MonetaryBalanceSheetLine,
  type MonetaryBalanceSheetPayload,
  type MonetaryNetPositionPayload,
} from "../server/services/accounting/monetary-fx-report-overlay/monetaryFxReportOverlay";
import {
  monetaryFxEligibility,
  translateMonetaryFxBalance,
  type MonetaryFxRate,
} from "../server/services/accounting/monetary-fx/monetaryFxValuationCore";
import { fxCurrency, fxDay, translateMonetaryAmount } from "../server/services/accounting/monetary-fx/monetaryFxRates";
import { fxAccount, fxValuation } from "./helpers/fxValuationFixture";

const position = (over: Partial<MonetaryNetPositionPayload> = {}): MonetaryNetPositionPayload => ({
  forUs: {
    total: 150,
    accounts: [
      { id: 10, name: "Cash", category: "Cash", value: 100 },
      { name: "Stock", value: 50 },
    ],
  },
  onUs: { total: 20, accounts: [{ id: 20, name: "Loan", category: "Loans", value: 20 }] },
  ...over,
});

describe("net position at the current rate", () => {
  it("leaves a report without both sides exactly as it was", () => {
    const payload = { netPosition: 5 };
    expect(applyVerifiedMonetaryFxOverlay(payload, fxValuation([fxAccount("ledger", 10, "100", "90")]))).toEqual({
      payload: { netPosition: 5 },
      appliedKeys: [],
      skipped: [],
      currentMonetaryTranslationDifferenceUsd: "0.000000",
      ledgerForUsDelta: 0,
      ledgerOnUsDelta: 0,
    });
  });

  it.each([
    ["a provisional account", fxAccount("ledger", 10, "100", "90", { provisional: true }), "unresolved"],
    ["no current translation", fxAccount("ledger", 10, "100", null), "unresolved"],
    ["no historical base", fxAccount("ledger", 10, "100", "90", { historicalBaseUsd: null }), "unresolved"],
    ["a translation that is not a number", fxAccount("ledger", 10, "100", "NaN"), "unresolved"],
    ["an account the report does not show", fxAccount("ledger", 99, "100", "90"), "missing_in_report"],
    ["a row that disagrees with the book", fxAccount("ledger", 10, "101", "90"), "historical_usd_mismatch"],
  ])("skips %s and keeps the total", (_label, account, reason) => {
    const result = applyVerifiedMonetaryFxOverlay(position(), fxValuation([account]));
    expect(result.skipped).toEqual([{ key: account.accountKey, reason }]);
    expect(result.appliedKeys).toEqual([]);
    expect(result.payload.forUs?.total).toBe(150);
  });

  it("skips an account the report lists twice", () => {
    const payload = position();
    payload.onUs?.accounts.push({ id: 10, name: "Cash again", value: 1 });
    const result = applyVerifiedMonetaryFxOverlay(payload, fxValuation([fxAccount("ledger", 10, "100", "90")]));
    expect(result.skipped).toEqual([{ key: "ledger:10", reason: "duplicate_report_row" }]);
  });

  it("says nothing about accounts under review, overridden by hand or excluded by the caller", () => {
    const result = applyVerifiedMonetaryFxOverlay(
      position(),
      fxValuation([
        fxAccount("ledger", 10, "100", "90", { eligibility: "needs_review" }),
        fxAccount("ledger", 20, "-20", "-30", { manualFxBookOverride: true }),
        fxAccount("ledger", 30, "1", "2"),
      ]),
      { skipAccountKeys: new Set(["ledger:30"]) }
    );
    expect(result).toMatchObject({ appliedKeys: [], skipped: [] });
  });

  it("moves a loan that turned into a debit to the other side as a deposit, and drops a zero balance", () => {
    const result = applyVerifiedMonetaryFxOverlay(
      position({
        equity: { total: 7, includedInNetPosition: true },
        netPositionLabel: "We owe more than we have",
        netPositionBreakdown: { assets: { total: 0 }, liabilities: [] },
      }),
      fxValuation([
        fxAccount("ledger", 20, "-20", "5", { category: "loan", eligibility: "loan" }),
        fxAccount("ledger", 10, "100", "0"),
      ])
    );
    const { payload } = result;
    expect(payload.forUs?.accounts.map((row) => [row.name, row.category, row.value])).toEqual([
      ["Stock", undefined, 50],
      ["Loan", "Loans Deposits", 5],
    ]);
    expect(payload.onUs).toMatchObject({ total: 0, accounts: [] });
    expect(payload).toMatchObject({ forUsTotal: 55, netPosition: 62, netPositionLabel: "We have more than we owe" });
    expect(payload.netPositionBreakdown).toMatchObject({ assets: { total: 55 }, liabilities: [], netPosition: 62 });
    expect(result).toMatchObject({ ledgerForUsDelta: -95, ledgerOnUsDelta: -20 });
  });

  it("drops the deposit wording when a loan goes back to the owing side and names a loss as liabilities", () => {
    const payload: MonetaryNetPositionPayload = {
      forUs: {
        accounts: [{ id: 20, name: "Loan", category: "Loans Deposits", value: 20 }],
        total: 20,
        breakdown: [{ name: "Loans Deposits", value: 20 }],
      },
      onUs: { accounts: [], total: 0, breakdown: [] },
    };
    const loan = fxAccount("ledger", 20, "20", "-4", { category: "loan", eligibility: "loan" });
    const { payload: after } = applyVerifiedMonetaryFxOverlay(payload, fxValuation([loan]));
    expect(after.onUs).toMatchObject({ total: 4, breakdown: [{ name: "Loans", value: 4 }] });
    expect(after.forUs?.breakdown).toEqual([]);
    expect(after).toMatchObject({ netPosition: -4, netPositionLabel: "Net Liabilities" });
  });

  it("shows gains and losses as their own rows and does not count them twice on a second read", () => {
    const valuation = fxValuation([
      fxAccount("ledger", 10, "100", "110", { nativeBalancesByCurrency: { CFA: "67320", USD: "3", EUR: "0" } }),
      fxAccount("ledger", 20, "-20", "-26", { category: "loan", eligibility: "loan" }),
      fxAccount("customer", 3, "50", "41"),
    ]);
    const start = position();
    start.forUs?.accounts.push(
      { partyKind: "customer", partyId: 3, name: "Client", value: 50 },
      { code: "FX_UNREALIZED_GAIN", name: "Unrealized FX Gains", value: 1 }
    );
    if (start.forUs) start.forUs.total = 201;
    const { payload } = applyVerifiedMonetaryFxOverlay(start, valuation, { showFxAsRows: true });
    const gain = payload.forUs?.accounts.find((row) => row.code === "FX_UNREALIZED_GAIN");
    const loss = payload.onUs?.accounts.find((row) => row.code === "FX_UNREALIZED_LOSS");
    expect(gain).toMatchObject({
      value: 11,
      breakdown: [{ label: "Account: Cash", native: "67320 CFA", usd: 10, bookUsd: 100, currentUsd: 110 }],
    });
    expect(loss).toMatchObject({
      value: 15,
      breakdown: [{ label: "Loan: Loan" }, { label: "Customer: Client", usd: 9 }],
    });
    expect(payload).toMatchObject({ forUsTotal: 211, onUsTotal: 35, netPosition: 176 });

    const again = applyVerifiedMonetaryFxOverlay(payload, valuation, { showFxAsRows: true });
    expect(again).toMatchObject({ appliedKeys: [], skipped: [] });
    expect(again.payload.forUsTotal).toBe(211);
  });

  it("moves a one-cent rounding difference to the account instead of calling it a loss", () => {
    const { payload, ledgerOnUsDelta } = applyVerifiedMonetaryFxOverlay(
      position({ onUs: { total: 20.01, accounts: [{ id: 20, name: "Loan", category: "Loans", value: 20.01 }] } }),
      fxValuation([fxAccount("ledger", 20, "-20.01", "-20", { bookClosingUsd: "-20.00" })]),
      { showFxAsRows: true }
    );
    expect(payload.onUs).toMatchObject({ total: 20, accounts: [{ name: "Loan", value: 20 }] });
    expect(ledgerOnUsDelta).toBe(-0.01);
  });

  it.each([
    [{ name: "x", partyKind: "customer", partyId: 4 }, "customer:4"],
    [{ name: "x", partyKind: "bank", partyId: 5 }, "bank:5"],
    [{ name: "x", bankAccountId: 6 }, "bank:6"],
    [{ name: "x", partyKind: "supplier", partyId: 7, id: 8 }, null],
    [{ name: "x", id: 1.5 }, null],
    [{ name: "x" }, null],
  ])("identifies the owner of report row %o", (row, key) => {
    expect(monetaryReportRowKey({ ...row, value: 1 })).toBe(key);
  });

  it("never matches a row whose value is not a number", () => {
    expect(reportRowMatchesBook(new Decimal(NaN), fxAccount("ledger", 1, "1", "1"))).toBe(false);
  });
});

describe("balance sheet at the current rate", () => {
  const line = (over: Partial<MonetaryBalanceSheetLine>): MonetaryBalanceSheetLine => ({
    kind: "ledger",
    id: 10,
    code: "C",
    name: "Cash",
    accountType: "Cash",
    balance: "100.00",
    ...over,
  });
  const sheet = (over: Partial<MonetaryBalanceSheetPayload> = {}): MonetaryBalanceSheetPayload => ({
    asOfDate: null,
    assets: { lines: [line({}), line({ id: null, kind: "computed", balance: "5.00" })], total: "105.00" },
    liabilities: { lines: [line({ id: 20, name: "Loan", balance: "40.00" })], total: "40.00" },
    equity: { lines: [], currentEarnings: "65.00", total: "65.00" },
    unclassified: { lines: [], total: "0" },
    difference: "0.00",
    balanced: true,
    ...over,
  });

  it("balances every translated line with one equity line and drops a zero balance", () => {
    const { payload, translationDifferenceUsd } = applyCurrentBalanceSheetFxOverlay(
      sheet(),
      fxValuation([fxAccount("ledger", 10, "100", "0"), fxAccount("ledger", 20, "-40", "12")])
    );
    expect(payload.assets.lines.map((row) => [row.name, row.balance])).toEqual([
      ["Cash", "5.00"],
      ["Loan", "12.00"],
    ]);
    expect(payload).toMatchObject({ liabilities: { lines: [], total: "0.00" }, difference: "0.00", balanced: true });
    expect(payload.equity.lines).toMatchObject([{ kind: "fxTranslation", balance: "-48.00", journalPosted: false }]);
    expect(translationDifferenceUsd).toBe("-48.000000");
  });

  it("adds no equity line when the current rate gives the booked amount", () => {
    const { payload, appliedKeys } = applyCurrentBalanceSheetFxOverlay(
      sheet(),
      fxValuation([fxAccount("ledger", 10, "100", "100")])
    );
    expect(appliedKeys).toEqual(["ledger:10"]);
    expect(payload.equity.lines).toEqual([]);
  });

  it.each([
    ["unresolved", fxAccount("ledger", 10, "100", "90", { provisional: true })],
    ["unresolved", fxAccount("ledger", 10, "100", "Infinity")],
    ["missing_in_report", fxAccount("bank", 10, "100", "90")],
    ["historical_usd_mismatch", fxAccount("ledger", 10, "90", "80")],
  ])("reports %s and changes nothing", (reason, account) => {
    const source = sheet();
    const result = applyCurrentBalanceSheetFxOverlay(source, fxValuation([account]));
    expect(result).toEqual({
      payload: source,
      appliedKeys: [],
      skipped: [{ key: account.accountKey, reason }],
      translationDifferenceUsd: "0.000000",
    });
  });

  it("reports a duplicated line, ignores reviewed accounts and leaves a past date alone", () => {
    const doubled = sheet({ liabilities: { lines: [line({})], total: "100.00" } });
    const account = fxAccount("ledger", 10, "100", "90");
    expect(applyCurrentBalanceSheetFxOverlay(doubled, fxValuation([account])).skipped).toEqual([
      { key: "ledger:10", reason: "duplicate_report_row" },
    ]);
    const reviewed = { ...account, eligibility: "needs_review" as const };
    expect(applyCurrentBalanceSheetFxOverlay(sheet(), fxValuation([reviewed])).skipped).toEqual([]);
    const past = sheet({ asOfDate: "2026-01-31" });
    expect(applyCurrentBalanceSheetFxOverlay(past, fxValuation([account])).payload).toBe(past);
  });
});

describe("account and customer lists at the current rate", () => {
  const row = { type: "ledger", accountId: 33, customerId: 3, balance: "50.00", balanceSide: "Dr" };
  const valuation = fxValuation([fxAccount("customer", 3, "50", "-40"), fxAccount("bank", 8, "-9", "-7")]);

  it("shows the translated balance on its new side for the party and the bank", () => {
    const [party, bank] = applyCurrentAccountsFxOverlay(
      [
        { ...row, partyBalance: "50.00", partyBalanceSide: "Dr" },
        { type: "bank", accountId: 8, balance: "9.00", balanceSide: "Cr" },
      ],
      valuation
    );
    expect(party).toMatchObject({ balance: "40.00", balanceSide: "Cr", partyBalance: "40.00", partyBalanceSide: "Cr" });
    expect(bank).toMatchObject({ balance: "7.00", balanceSide: "Cr", historicalBalanceUsd: "-9.000000" });
  });

  it.each([
    ["an amount outside the ledger", { partyBalance: "50.00", partyBalanceSide: "Dr", notInLedgerTotal: "3" }],
    ["held charges", { partyBalance: "50.00", partyBalanceSide: "Dr", heldUnfinalizedCharges: 2 }],
    ["a party balance on the other side", { partyBalance: "50.00", partyBalanceSide: "Cr" }],
    ["a different book balance", { balance: "70.00" }],
  ])("keeps the booked figures as provisional for %s", (_label, over) => {
    const source = { ...row, ...over };
    expect(applyCurrentAccountsFxOverlay([source], valuation)).toEqual([{ ...source, monetaryFxProvisional: true }]);
  });

  it("returns a row it cannot own unchanged and marks an unresolved account", () => {
    const supplier = { type: "supplier", accountId: 3, balance: "1.00", balanceSide: "Dr" };
    const plain = { type: "ledger", accountId: 77, balance: "1.00", balanceSide: "Dr" };
    const open = { type: "ledger", accountId: 5, balance: "1.00", balanceSide: "Dr" };
    expect(
      applyCurrentAccountsFxOverlay([supplier, plain, open], fxValuation([fxAccount("ledger", 5, "1", null)]))
    ).toEqual([supplier, plain, { ...open, monetaryFxProvisional: true }]);
  });

  it("translates a customer row with its ledger figures and refuses held charges or a mismatch", () => {
    const rows = [
      { id: 3, balance: 50, balanceSide: "Dr", ledgerBalance: 50 },
      { id: 3, balance: 50, balanceSide: "Cr" },
      { id: 3, balance: 50, balanceSide: "Dr", heldUnfinalizedCharges: 1 },
      { id: 4, balance: 1, balanceSide: "Dr" },
    ];
    const [translated, mismatch, held, unknown] = applyCurrentCustomerFxOverlay(rows, valuation);
    expect(translated).toMatchObject({
      balance: 40,
      balanceSide: "Cr",
      ledgerBalance: 40,
      generalLedgerBalanceSide: "Cr",
    });
    expect(mismatch).toEqual({ ...rows[1], monetaryFxProvisional: true });
    expect(held).toEqual({ ...rows[2], monetaryFxProvisional: true });
    expect(unknown).toBe(rows[3]);
  });
});

describe("monetary valuation rules", () => {
  const candidate = { kind: "ledger" as const, id: 1, code: "X", name: "Till" };
  it.each([
    [{ accountType: null, subType: "Cash" }, "cash_bank"],
    [{ accountType: "", subType: "bank" }, "cash_bank"],
    [{ accountType: "", subType: "Loans" }, "loan"],
    [{ accountType: "", subType: "loan" }, "loan"],
    [{ accountType: "", subType: "current asset" }, "needs_review"],
    [{ accountType: "", subType: "asset" }, "needs_review"],
    [{ accountType: "Current Asset", subType: null }, "needs_review"],
    [{ accountType: "Supplier", subType: null }, "excluded"],
    [{ accountType: "Cash", subType: null, name: "Raw material" }, "excluded"],
  ])("classifies %o as %s", (over, expected) => {
    expect(monetaryFxEligibility({ ...candidate, ...over })).toBe(expected);
  });

  const quote = (over: Partial<MonetaryFxRate>): MonetaryFxRate => ({
    currency: "ZMW",
    rate: "20",
    direction: "FOREIGN_PER_USD",
    effectiveDate: "2026-01-01",
    ...over,
  });
  it.each([
    ["foreign per dollar", quote({}), "10.000000", []],
    ["dollars per unit", quote({ rate: "0.05", direction: "USD_PER_FOREIGN" }), "10.000000", []],
    ["another currency", quote({ currency: "EUR" }), null, ["ZMW"]],
    ["a word", quote({ rate: "abc" }), null, ["ZMW"]],
    ["zero", quote({ rate: "0" }), null, ["ZMW"]],
  ])("translates 200 ZMW with a rate quoted as %s", (_label, rate, translated, unresolved) => {
    const result = translateMonetaryFxBalance(
      new Map([["ZMW", new Decimal(200)]]),
      new Decimal(9),
      new Map([["ZMW", rate]])
    );
    expect(result).toMatchObject({
      currentTranslatedUsd: translated,
      unresolvedCurrencies: unresolved,
      provisional: translated === null,
      translationDifferenceUsd: translated === null ? null : "1.000000",
    });
  });

  it("names the currencies it cannot read and never guesses a total", () => {
    const amounts = new Map([
      ["", new Decimal(1)],
      ["12", new Decimal(1)],
      ["USD", new Decimal(5)],
      ["ZMW", new Decimal(0)],
    ]);
    expect(translateMonetaryFxBalance(amounts, new Decimal(NaN), new Map())).toEqual({
      nativeBalancesByCurrency: { USD: "5.000000" },
      currentTranslatedUsd: null,
      historicalBaseUsd: null,
      translationDifferenceUsd: null,
      unresolvedCurrencies: ["UNKNOWN", "12"],
      provisional: true,
    });
  });

  it("reads XOF as CFA and refuses bad currencies, dates and amounts", () => {
    expect(fxCurrency(" xof ")).toBe("CFA");
    expect(() => fxCurrency("US")).toThrow("Currency must be a three-letter currency code");
    expect(() => fxDay("01/02/2026")).toThrow("Use YYYY-MM-DD");
    expect(() => fxDay("2026-02-30")).toThrow("Invalid effective date");
    const rate = {
      currency: "CFA",
      baseCurrency: "USD",
      effectiveDate: "2026-01-01",
      rateBasePerUnit: "0.0016339869",
      rateUnitPerBase: "612.0000000000",
      source: "DIRECT_RECORDED" as const,
      rateId: 1,
    };
    expect(translateMonetaryAmount("61200", rate)).toBe("100.000000");
    expect(translateMonetaryAmount("1000", { ...rate, source: "INVERSE_RECORDED" })).toBe("1.633987");
    expect(() => translateMonetaryAmount("Infinity", rate)).toThrow("Invalid original currency amount");
  });
});
