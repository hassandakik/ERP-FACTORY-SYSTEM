import { describe, expect, it } from "vitest";
import { parseGoldenCoastPhase7TransferInput } from "../server/services/accounting/golden-coast-hadi-transfer/parseGoldenCoastTransferInput";
import {
  parseGoldenCoastPhase8ContainerInput,
  planGoldenCoastPhase8Funding,
} from "../server/services/accounting/golden-coast-container-offload/parseGoldenCoastContainerInput";
import {
  parseGoldenCoastPhase8OffloadInput,
  planGoldenCoastPhase8Offload,
} from "../server/services/accounting/golden-coast-container-offload/goldenCoastContainerOffloadHelpers";
import {
  parseGoldenCoastPhase9WithdrawalInput,
  planGoldenCoastPhase9Withdrawal,
} from "../server/services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";
import {
  parseGoldenCoastFreshStartHadiPayment,
  planGoldenCoastFreshStartHadiPayment,
} from "../server/services/accounting/golden-coast/goldenCoastFreshStartHadiPayment";
import {
  GOLDEN_COAST_EQUITY_SALES_CASH_CONFIRMATION,
  parseGoldenCoastEquitySalesCashInput,
} from "../server/services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement";
import { parseGoldenCoastPhase10SettlementInput } from "../server/services/accounting/golden-coast-sales-cash-settlement/goldenCoastSalesCashSettlement";
import {
  buildGoldenCoastPhase11MonthlyClosePosting,
  parseGoldenCoastPhase11CloseInput,
  planGoldenCoastPhase11MonthlyClose,
} from "../server/services/accounting/golden-coast-monthly-close/goldenCoastMonthlyClose";

type Body = Record<string, unknown>;
const GC = 4;
const HADI = 9;
const DAY = "2026-10-05";
const bank = { kind: "bank", id: 6 };
const long = "x".repeat(600);

type Parser = { parse: (body: unknown, companyId?: number) => unknown; body: Body; date?: string; account?: string };
const parsers: Record<string, Parser> = {
  "HADI transfer": {
    parse: (body, companyId = GC) => parseGoldenCoastPhase7TransferInput({ companyId, parentCompanyId: HADI, body }),
    body: {
      operation: "collect_via_hadi",
      transferDate: DAY,
      amountUsd: "10.5",
      clientRequestId: "r-1",
      hadiCashAccount: bank,
    },
    date: "transferDate",
    account: "hadiCashAccount",
  },
  container: {
    parse: (body, companyId = GC) => parseGoldenCoastPhase8ContainerInput({ companyId, body }),
    body: {
      clientRequestId: "r-1",
      supplierName: "Mill",
      invoiceNumber: "INV-1",
      invoiceDate: DAY,
      fundingAccount: bank,
      lines: [{ stockItemId: 1, articleCode: "A", qty: "2", unitRateUsd: "3.5" }],
    },
    date: "invoiceDate",
    account: "fundingAccount",
  },
  offload: {
    parse: (body, companyId = GC) => parseGoldenCoastPhase8OffloadInput({ companyId, body }),
    body: { clientRequestId: "r-1", containerId: 1, locationId: 2, offloadDate: DAY, chargeFundingAccount: bank },
    date: "offloadDate",
    account: "chargeFundingAccount",
  },
  "savings withdrawal": {
    parse: (body, companyId = GC) => parseGoldenCoastPhase9WithdrawalInput({ companyId, body }),
    body: {
      withdrawalDate: DAY,
      amountUsd: 10.5,
      clientRequestId: "r-1",
      paymentAccount: bank,
      reason: "Family need",
      confirmation: "WITHDRAW HASSAN SAVINGS",
    },
    date: "withdrawalDate",
    account: "paymentAccount",
  },
  "Fresh Start payment": {
    parse: (body, companyId = GC) => parseGoldenCoastFreshStartHadiPayment({ companyId, hadiCompanyId: HADI, body }),
    body: { paymentDate: DAY, amountUsd: "10.5", clientRequestId: "r-1", hadiCashAccount: bank },
    date: "paymentDate",
    account: "hadiCashAccount",
  },
  "equity settlement": {
    parse: (body, companyId = GC) => parseGoldenCoastEquitySalesCashInput({ companyId, body }),
    body: {
      settlementDate: DAY,
      amountUsd: "10.5",
      clientRequestId: "r-1",
      reason: "Owner agreed",
      confirmation: GOLDEN_COAST_EQUITY_SALES_CASH_CONFIRMATION,
    },
    date: "settlementDate",
  },
  "sales cash settlement": {
    parse: (body, companyId = GC) => parseGoldenCoastPhase10SettlementInput({ companyId, body }),
    body: { settlementDate: DAY, amountUsd: "10.5", clientRequestId: "r-1", receiptAccount: bank },
    date: "settlementDate",
    account: "paymentAccount",
  },
  "monthly close": {
    parse: (body, companyId = GC) => parseGoldenCoastPhase11CloseInput({ companyId, body }),
    body: { periodMonth: "2026-10", clientRequestId: "r-1", reference: " note " },
  },
};

describe.each(Object.entries(parsers))("Golden Coast %s request", (_name, { parse, body, date, account }) => {
  const refuse = (change: Body, message: RegExp | string) =>
    expect(() => parse({ ...body, ...change })).toThrow(message);
  it("accepts a complete request", () => {
    expect(parse(body)).toMatchObject({ companyId: GC, clientRequestId: "r-1" });
  });
  it("refuses a missing body or company", () => {
    for (const bad of [null, [], "text"]) expect(() => parse(bad)).toThrow(/required|must be an object/);
    expect(() => parse(body, 0)).toThrow("companyId must be a positive integer");
  });
  it("refuses an unusable request id", () => {
    refuse({ clientRequestId: undefined }, "clientRequestId");
    refuse({ clientRequestId: "a b" }, "clientRequestId");
    refuse({ clientRequestId: "x".repeat(65) }, "clientRequestId");
  });
  if (date)
    it("refuses a date that is no calendar date or before the cutover", () => {
      refuse({ [date]: 5 }, date);
      refuse({ [date]: "05/10/2026" }, date);
      refuse({ [date]: "2026-13-01" }, date);
      refuse({ [date]: "2026-09-31" }, date);
      refuse({ [date]: "2026-08-31" }, "cannot be earlier than the Golden Coast cutover date");
    });
  if (account)
    it("refuses an account that is neither ledger nor bank", () => {
      refuse({ [account]: [] }, account);
      refuse({ [account]: { kind: "cash", id: 1 } }, `${account}.kind must be "ledger" or "bank"`);
      refuse({ [account]: { kind: "ledger", id: -1 } }, `${account}.id must be a positive integer`);
      expect(parse({ ...body, [account]: { kind: "ledger", id: 3 } })).toMatchObject({ companyId: GC });
    });
  if ("amountUsd" in body)
    it("refuses an amount that is not positive dollars and cents", () => {
      refuse({ amountUsd: {} }, "amountUsd");
      refuse({ amountUsd: "abc" }, "amountUsd must be a finite number");
      refuse({ amountUsd: "Infinity" }, "amountUsd must be a finite number");
      refuse({ amountUsd: "0" }, "amountUsd must be greater than zero");
      refuse({ amountUsd: "1.005" }, "amountUsd supports at most 2 decimal places");
    });
});

describe("Golden Coast request texts", () => {
  it.each(["HADI transfer", "savings withdrawal", "equity settlement", "sales cash settlement"])(
    "keeps a short reference of a %s",
    (name) => {
      const { parse, body } = parsers[name];
      expect(parse({ ...body, reference: " ok " })).toMatchObject({ reference: "ok" });
      expect(parse({ ...body, reference: "  " })).toMatchObject({ reference: null });
      expect(() => parse({ ...body, reference: 5 })).toThrow("reference must be a string");
      expect(() => parse({ ...body, reference: long })).toThrow("reference must be at most 200 characters");
    }
  );
  it.each(["savings withdrawal", "equity settlement"])("needs an exact confirmation and a reason for a %s", (name) => {
    const { parse, body } = parsers[name];
    expect(() => parse({ ...body, confirmation: "yes" })).toThrow("confirmation must be exactly");
    expect(() => parse({ ...body, reason: "no" })).toThrow("reason must be at least 5 characters");
    expect(() => parse({ ...body, reason: null })).toThrow("reason is required");
    expect(() => parse({ ...body, reason: long })).toThrow("reason must be at most 500 characters");
  });
  it("keeps both companies and accounts of a HADI transfer apart", () => {
    const { parse, body } = parsers["HADI transfer"];
    expect(() => parse(body, HADI)).toThrow("must be different companies");
    expect(() => parse({ ...body, operation: "send" })).toThrow("operation must be either");
    expect(() => parse({ ...body, goldenCoastCashAccount: bank })).toThrow(
      "goldenCoastCashAccount must not be supplied"
    );
    expect(() => parse({ ...body, operation: "remit_from_hadi" })).toThrow("goldenCoastCashAccount is required");
    expect(() => parsers["Fresh Start payment"].parse(parsers["Fresh Start payment"].body, HADI)).toThrow(
      "must be different"
    );
  });
  it("checks each container line", () => {
    const { parse, body } = parsers.container;
    const line = { stockItemId: 1, articleCode: "A", qty: "2", unitRateUsd: "3.5" };
    const lines = (change: Body) => () => parse({ ...body, lines: [{ ...line, ...change }] });
    expect(lines({ qty: "0" })).toThrow("lines[0].qty must be greater than zero");
    expect(lines({ qty: "0.00001" })).toThrow("at most 4 decimals");
    expect(lines({ qty: "NaN" })).toThrow("lines[0].qty must be numeric");
    expect(lines({ qty: null })).toThrow("lines[0].qty must be numeric");
    expect(lines({ unitRateUsd: "1.00001" })).toThrow("lines[0].unitRateUsd must be greater than zero");
    expect(lines({ articleCode: long })).toThrow("lines[0].articleCode must be at most 100 characters");
    expect(lines({ description: 5 })).toThrow("lines[0].description must be a string");
    expect(lines({ description: long })).toThrow("lines[0].description must be at most 500 characters");
    expect(() => parse({ ...body, lines: [] })).toThrow("at least one container line");
    expect(() => parse({ ...body, lines: Array.from({ length: 101 }, () => line) })).toThrow("at most 100 lines");
    expect(() => parse({ ...body, reserveUsd: "-1" })).toThrow("reserveUsd cannot be negative");
    const parsed = parseGoldenCoastPhase8ContainerInput({
      companyId: GC,
      body: { ...body, supplierId: "7", reserveUsd: 5, notes: " ", lines: [{ ...line, description: " " }] },
    });
    expect(parsed).toMatchObject({
      supplierId: 7,
      reserveUsd: "5.00",
      notes: null,
      lines: [{ qty: "2.0000", description: null }],
    });
    expect(planGoldenCoastPhase8Funding(parsed)).toMatchObject({ goodsCostUsd: "7.00", totalFundingUsd: "12.00" });
    const tiny = { ...parsed, lines: [{ ...parsed.lines[0], qty: "0.0001", unitRateUsd: "0.0001" }] };
    expect(() => planGoldenCoastPhase8Funding(tiny)).toThrow("goods cost must be greater than zero");
  });
});

describe("Golden Coast offload charges", () => {
  const charge = (change: Body = {}) => ({ chargeType: "duty", amountUsd: "10", ...change });
  const offload = (charges: unknown, change: Body = {}) =>
    parseGoldenCoastPhase8OffloadInput({
      companyId: GC,
      body: { ...parsers.offload.body, chargeFundingAccount: null, charges, ...change },
    });
  const funded = (origin: "phase8" | "cutover" | "fresh_start_excel", change: Body = {}) => ({
    containerId: 1,
    companyId: GC,
    origin,
    fundingVoucherId: 3,
    goodsCostUsd: "100",
    reserveUsd: origin === "phase8" ? "15" : "0",
    fundingAccount: { kind: "bank" as const, id: 6 },
    lines: [{ stockItemId: 1, articleCode: "A", description: null, qty: "10", unitRateUsd: "9" }],
    ...change,
  });
  it("refuses unreadable charges", () => {
    expect(() => offload("x")).toThrow("charges must be an array");
    expect(() => offload(Array.from({ length: 51 }, () => charge()))).toThrow("at most 50 items");
    expect(() => offload([charge({ chargeType: "bribe" })])).toThrow("charges[0].chargeType must be");
    expect(() => offload([charge({ amountUsd: "0" })])).toThrow("charges[0].amountUsd must be greater than zero");
    expect(() => offload([charge({ amountUsd: "1.001" })])).toThrow("at most 2 decimals");
    expect(offload(null).charges).toEqual([]);
  });
  it("spreads charges over the stock and returns the unused reserve", () => {
    const plan = planGoldenCoastPhase8Offload({ offload: offload([charge()]), funded: funded("phase8") });
    expect(plan).toMatchObject({ actualChargesUsd: "10.00", unusedReserveUsd: "5.00", totalFinalCostUsd: "110.00" });
    expect(plan.lines[0]).toMatchObject({ landedUnitCostUsd: "1.000000", finalUnitCostUsd: "10.000000" });
  });
  it("adds the invoice adjustment only for an imported container", () => {
    const direct = { offload: offload([charge({ fundingAccount: bank })]) };
    const excel = planGoldenCoastPhase8Offload({ ...direct, funded: funded("fresh_start_excel") });
    expect(excel.lines[0]).toMatchObject({ landedUnitCostUsd: "2.000000", finalUnitCostUsd: "11.000000" });
    const cutover = planGoldenCoastPhase8Offload({ ...direct, funded: funded("cutover") });
    expect(cutover).toMatchObject({ unusedReserveUsd: "0.00", lines: [{ finalUnitCostUsd: "10.000000" }] });
  });
  it("refuses funding that does not fit the container", () => {
    const plan = (input: ReturnType<typeof offload>, state: ReturnType<typeof funded>) => () =>
      planGoldenCoastPhase8Offload({ offload: input, funded: state });
    const own = charge({ fundingAccount: bank });
    expect(plan(offload([charge({ amountUsd: "16" })]), funded("phase8"))).toThrow("exceed the funded reserve 15.00");
    expect(plan(offload([own]), funded("phase8"))).toThrow("settles its charges from reserve");
    expect(plan(offload([charge()], { chargeFundingAccount: bank }), funded("phase8"))).toThrow("from reserve");
    expect(plan(offload([own], { chargeFundingAccount: bank }), funded("cutover"))).toThrow("Select a funding account");
    expect(plan(offload([own, charge()]), funded("cutover"))).toThrow("Select a funding account for every charge");
    expect(plan(offload([charge()]), funded("cutover"))).toThrow("chargeFundingAccount is required");
    expect(plan(offload([]), funded("cutover", { reserveUsd: "1" }))).toThrow("cannot carry a cash reserve");
    expect(plan(offload([]), funded("phase8", { companyId: HADI }))).toThrow("does not belong");
    expect(plan(offload([]), funded("phase8", { containerId: 2 }))).toThrow("does not belong");
    expect(plan(offload([]), funded("phase8", { lines: [] }))).toThrow("no positive quantity");
  });
});

describe("Golden Coast balances and monthly close", () => {
  it("never pays out more than is held", () => {
    const withdrawal = parseGoldenCoastPhase9WithdrawalInput({
      companyId: GC,
      body: parsers["savings withdrawal"].body,
    });
    const plan = (savingsBalanceUsd: string) => () =>
      planGoldenCoastPhase9Withdrawal({ withdrawal, savingsBalanceUsd });
    expect(plan("10.5")()).toMatchObject({ savingsBalanceBeforeUsd: "10.50", savingsBalanceAfterUsd: "0.00" });
    expect(plan("10.49")).toThrow("exceeds the available Hassan Savings balance 10.49");
    expect(plan("-1")).toThrow("negative credit balance");
    expect(plan("1.0000001")).toThrow("unsupported precision");
    const payment = parseGoldenCoastFreshStartHadiPayment({
      companyId: GC,
      hadiCompanyId: HADI,
      body: parsers["Fresh Start payment"].body,
    });
    const pay =
      (gcSalesCashPayableUsd: string, outstandingHadiSalesCashUsd: string, hadiIntercompanyAssetUsd: string) => () =>
        planGoldenCoastFreshStartHadiPayment({
          payment,
          gcSalesCashPayableUsd,
          outstandingHadiSalesCashUsd,
          hadiIntercompanyAssetUsd,
        });
    expect(pay("20", "11", "10.5")()).toMatchObject({
      gcSalesCashPayableAfterUsd: "9.50",
      hadiIntercompanyAssetAfterUsd: "0.00",
    });
    expect(pay("20", "11", "10")).toThrow("exceeds the available payable/HADI balance 10.00");
    expect(pay("-1", "11", "10")).toThrow("gcSalesCashPayableUsd cannot be negative");
  });
  const accounts = {
    salesAccountId: 1,
    cogsAccountId: 2,
    sharedChargesAccountId: 3,
    correctionSuspenseAccountId: 4,
    profitPendingDistributionAccountId: 5,
    freshStartEquityAccountId: 6,
    hassanEquityAccountId: 7,
  };
  const close = parseGoldenCoastPhase11CloseInput({ companyId: GC, body: parsers["monthly close"].body });
  const post = (
    revenue: string,
    cogs: string,
    shared: string,
    manualAdjustmentUsd = "0",
    change: Partial<typeof accounts> = {}
  ) => {
    const plan = planGoldenCoastPhase11MonthlyClose({
      close,
      totalRevenueUsd: revenue,
      totalCogsUsd: cogs,
      totalSharedChargesUsd: shared,
      manualAdjustmentUsd,
    });
    const request = buildGoldenCoastPhase11MonthlyClosePosting({
      plan,
      accounts: { ...accounts, ...change },
      digest: "d",
    });
    const totals = new Map<number, number>();
    for (const e of request.entries) {
      const id = Number(e.ledgerAccountId);
      totals.set(id, (totals.get(id) ?? 0) + Number(e.debitAmount) - Number(e.creditAmount));
    }
    return { plan, balances: Object.fromEntries(totals) };
  };
  it("splits a profit and a loss equally and clears the pending account", () => {
    expect(post("100", "40", "10").balances).toEqual({ 1: 100, 2: -40, 3: -10, 5: 0, 6: -25, 7: -25 });
    expect(post("10", "40", "0").balances).toEqual({ 1: 10, 2: -40, 5: 0, 6: 15, 7: 15 });
  });
  it("closes a month of returns, where every balance is on its other side", () => {
    expect(post("-100", "-40", "-10").balances).toEqual({ 1: -100, 2: 40, 3: 10, 5: 0, 6: 25, 7: 25 });
  });
  it("books an approved difference to suspense and needs its accounts", () => {
    expect(post("100", "0", "0", "20").balances[4]).toBe(20);
    expect(post("100", "0", "0", "-20").balances[4]).toBe(-20);
    expect(() => post("100", "0", "0", "20", { correctionSuspenseAccountId: 0 })).toThrow(
      "suspense ledger is not configured"
    );
    expect(() => post("100", "0", "10", "0", { sharedChargesAccountId: 0 })).toThrow(
      "Shared Charges account is required"
    );
    expect(() => post("0", "0", "0")).toThrow("no closeable Golden Coast activity");
    expect(() => post("1.001", "0", "0")).toThrow("totalRevenueUsd supports at most 2 decimal places");
    expect(() => post("x", "0", "0")).toThrow("totalRevenueUsd must be a finite number");
  });
  it("closes only real months", () => {
    const month = (periodMonth: unknown) => () =>
      parseGoldenCoastPhase11CloseInput({ companyId: GC, body: { periodMonth, clientRequestId: "r-1" } });
    expect(month("2026-02")()).toEqual({
      companyId: GC,
      periodMonth: "2026-02",
      clientRequestId: "r-1",
      reference: null,
    });
    expect(month("2026-2")).toThrow("periodMonth must use YYYY-MM");
    expect(month(202602)).toThrow("periodMonth must use YYYY-MM");
    expect(month("2026-13")).toThrow("periodMonth must be a real calendar month");
  });
});
