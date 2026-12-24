import { describe, expect, it } from "vitest";
import { parseGoldenCoastPhase5SaleInput } from "../server/services/accounting/golden-coast-pos-sale/parseGoldenCoastSaleInput";
import { planGoldenCoastPhase5Sale } from "../server/services/accounting/golden-coast-pos-sale/planGoldenCoastSale";
import type { GoldenCoastFifoLot } from "../server/services/accounting/golden-coast-pos-sale/goldenCoastPosSaleDecimalOf";
import { planGoldenCoastPhase6SpecialLocationDeduction } from "../server/services/accounting/golden-coast/goldenCoastSpecialLocationDeduction";
import { buildGoldenCoastCutoverFifoPlan } from "../server/services/accounting/golden-coast/goldenCoastCutoverFifo";
import { buildGoldenCoastExistingPositionCarryForwardPlan } from "../server/services/accounting/golden-coast/goldenCoastExistingPositionCarryForward";
import {
  goldenCoastPhase13IntercompanyDefinitions,
  planGoldenCoastPhase13IntercompanyAccount,
  summarizeGoldenCoastPhase13IntercompanyAccount,
  type GoldenCoastPhase13LedgerRow,
} from "../server/services/accounting/golden-coast/goldenCoastIntercompany";

const GC = 4;
type Body = Record<string, unknown>;
const saleBody = {
  locationId: 2,
  saleDate: "2026-10-05",
  customerName: "Walk-in",
  clientRequestId: "s-1",
  lines: [{ stockItemId: 1, qty: "3", unitPriceUsd: "10" }],
};
const parse = (change: Body = {}, companyId = GC, maxLines?: number) =>
  parseGoldenCoastPhase5SaleInput({ companyId, body: { ...saleBody, ...change }, maxLines });

describe("Golden Coast sale request", () => {
  const line = (change: Body) => ({ lines: [{ ...saleBody.lines[0], ...change }] });
  it.each<[string, Body, string]>([
    ["no lines", { lines: [] }, "at least one sale line"],
    ["a line that is no object", { lines: ["x"] }, "lines[0] must be an object"],
    ["one item on two lines", { lines: [saleBody.lines[0], saleBody.lines[0]] }, "lines[1] repeats stock item #1"],
    ["a line without an item", line({ stockItemId: 0 }), "lines[0].stockItemId must be a positive integer"],
    ["no quantity", line({ qty: null }), "lines[0].qty must be a number"],
    ["an unreadable quantity", line({ qty: "x" }), "lines[0].qty must be numeric"],
    ["an endless quantity", line({ qty: "Infinity" }), "lines[0].qty must be a finite number"],
    ["a zero quantity", line({ qty: "0" }), "lines[0].qty must be greater than zero"],
    ["too fine a quantity", line({ qty: "0.00001" }), "lines[0].qty supports at most"],
    ["a negative price", line({ unitPriceUsd: "-1" }), "lines[0].unitPriceUsd cannot be negative"],
    ["a price in fractions of a cent", line({ unitPriceUsd: "1.001" }), "lines[0].unitPriceUsd supports at most"],
    ["a description that is no text", line({ description: 4 }), "lines[0].description must be a string"],
    ["a long description", line({ description: "x".repeat(201) }), "must be at most 200 characters"],
    ["no customer", { customerName: " " }, "customerName is required"],
    ["a long customer name", { customerName: "x".repeat(201) }, "customerName must be at most 200"],
    ["a date in another format", { saleDate: "05/10/2026" }, "saleDate must be an ISO calendar date"],
    ["a day that does not exist", { saleDate: "2026-09-31" }, "saleDate must be an ISO calendar date"],
    ["an unusable request id", { clientRequestId: "a b" }, "clientRequestId contains unsupported"],
  ])("refuses %s", (_name, change, message) => {
    expect(() => parse(change)).toThrow(message);
  });
  it("refuses a missing body and too many lines", () => {
    expect(() => parseGoldenCoastPhase5SaleInput({ companyId: GC, body: [] })).toThrow("request body is required");
    expect(() => parse({ lines: [1, 2] }, GC, 1)).toThrow("at most 1 sale lines");
    expect(parse(line({ description: " " }))).toMatchObject({ notes: null, lines: [{ description: null }] });
  });
});

describe("Golden Coast FIFO sale", () => {
  const lot = (id: number, change: Partial<GoldenCoastFifoLot> = {}): GoldenCoastFifoLot => ({
    id,
    companyId: GC,
    locationId: 2,
    stockItemId: 1,
    articleCode: "A",
    description: null,
    sourceType: "golden_coast_cutover",
    qtyRemaining: "2",
    finalUnitCostUsd: "4",
    createdAt: "2026-09-01",
    ...change,
  });
  const sell = (lots: GoldenCoastFifoLot[], change: Body = {}) =>
    planGoldenCoastPhase5Sale({ sale: parse(change), lots });
  it("takes the oldest lot first, then the lowest id", () => {
    const plan = sell([
      lot(3, { createdAt: "2026-09-02", finalUnitCostUsd: "9" }),
      lot(2, { finalUnitCostUsd: "5", description: "red" }),
      lot(1, { qtyRemaining: "0" }),
      lot(5, { createdAt: null, qtyRemaining: "0.5" }),
    ]);
    expect(plan.lines[0].allocations.map((a) => [a.lotId, a.qty, a.qtyRemainingAfter])).toEqual([
      [5, "0.5000", "0.0000"],
      [2, "2.0000", "0.0000"],
      [3, "0.5000", "1.5000"],
    ]);
    expect(plan).toMatchObject({ revenueUsd: "30.00", cogsUsd: "16.50" });
  });
  it.each<[string, GoldenCoastFifoLot[], Body, string]>([
    ["a lot listed twice", [lot(1), lot(1)], {}, "supplied more than once"],
    ["a lot of another company", [lot(1, { companyId: 9 })], {}, "belongs to company 9"],
    ["a lot elsewhere", [lot(1, { locationId: 3 })], {}, "is not held at location 2"],
    ["a lot without a location", [lot(1, { locationId: null })], {}, "is not held at location 2"],
    ["too little stock", [lot(1)], {}, "available 2.0000, requested 3.0000"],
    ["no stock at all", [], {}, "Insufficient Golden Coast FIFO stock"],
    [
      "a sale for nothing",
      [lot(1, { qtyRemaining: "3" })],
      { lines: [{ stockItemId: 1, qty: 3, unitPriceUsd: 0 }] },
      "positive revenue",
    ],
  ])("refuses %s", (_name, lots, change, message) => {
    expect(() => sell(lots, change)).toThrow(message);
  });
  it("deducts a rate per unit at the special location", () => {
    const salePlan = sell([lot(1, { qtyRemaining: "3" })]);
    const plan = (deductionPerQtyUsd: string | number, change = {}) =>
      planGoldenCoastPhase6SpecialLocationDeduction({ salePlan: { ...salePlan, ...change }, deductionPerQtyUsd });
    expect(plan("1.5")).toMatchObject({ deductionUsd: "4.50", totalQty: "3.0000" });
    expect(plan(0)).toBeNull();
    expect(() => plan("x")).toThrow("deductionPerQtyUsd must be numeric");
    expect(() => plan(Infinity)).toThrow("deductionPerQtyUsd must be numeric");
    expect(() => plan(-1)).toThrow();
    expect(() => plan(1, { locationId: 0 })).toThrow("locationId must be a positive integer");
  });
});

describe("Golden Coast stock snapshots", () => {
  const row = (inventoryId: number, change: Body = {}) => ({
    inventoryId,
    locationId: 2,
    stockItemId: inventoryId,
    articleCode: "A",
    quantity: "2",
    averageRate: "5",
    ...change,
  });
  const accounts = { stockInHandAccountId: 11, stockOtwAccountId: 12, openingBalanceClearingAccountId: 13 };
  const cutover = (inventory: ReturnType<typeof row>[], stockInHandOpeningUsd: string | number = "20") =>
    buildGoldenCoastCutoverFifoPlan({ companyId: GC, stockInHandOpeningUsd, inventory });
  const carry = (
    inventory: ReturnType<typeof row>[],
    otw: { containerId: number; containerNumber: string; valueUsd: string }[] = [],
    own = accounts
  ) =>
    buildGoldenCoastExistingPositionCarryForwardPlan({ companyId: GC, accounts: own, inventory, otwContainers: otw });
  it.each<[string, ReturnType<typeof row>[], string]>([
    ["an invalid id", [row(0)], "inventoryId must be a positive integer"],
    ["no article code", [row(1, { articleCode: " " })], "inventory 1 is missing an article code"],
    ["a repeated row", [row(1), row(1)], "duplicate inventory row 1"],
    [
      "one item twice at a location",
      [row(1), row(2, { stockItemId: 1 })],
      "duplicate stock item/location snapshot 1:2",
    ],
    ["an unreadable quantity", [row(1, { quantity: "x" })], "inventory 1 quantity must be numeric"],
    ["an endless rate", [row(1, { averageRate: Infinity })], "inventory 1 averageRate must be numeric"],
    ["a negative quantity", [row(1, { quantity: "-1" })], "cannot be negative"],
    ["a negative rate", [row(1, { averageRate: "-1" })], "cannot be negative"],
    ["stock without a cost", [row(1, { averageRate: "0" })], "inventory 1"],
  ])("refuses %s in both snapshots", (_name, inventory, message) => {
    expect(() => cutover(inventory)).toThrow(message);
    expect(() => carry(inventory)).toThrow(message);
  });
  it("matches the opening stock value", () => {
    expect(cutover([row(1), row(2, { description: "red" }), row(3, { quantity: 0 })]).movements).toHaveLength(2);
    expect(() => cutover([row(1)], "-1")).toThrow("stockInHandOpeningUsd cannot be negative");
    expect(() => cutover([row(1)], "500")).toThrow();
  });
  it("carries stock and goods in transit forward against clearing", () => {
    const container = { containerId: 5, containerNumber: "C-5", valueUsd: "30" };
    const plan = carry([row(1), row(2, { quantity: "0" })], [container]);
    expect(plan).toMatchObject({
      stockInHandUsd: "10.00",
      stockOtwUsd: "30.00",
      totalPositionUsd: "40.00",
      fifoMovementCount: 1,
    });
    expect(plan.journalEntries.map((e) => [e.ledgerAccountId, e.debitAmount, e.creditAmount])).toEqual([
      [11, "10.00", "0.00"],
      [12, "30.00", "0.00"],
      [13, "0.00", "40.00"],
    ]);
    expect(carry([], [container]).journalEntries).toHaveLength(2);
    expect(carry([row(1)]).journalEntries).toHaveLength(2);
    expect(() => carry([], [container, container])).toThrow("duplicate OTW container 5");
    expect(() => carry([], [{ ...container, valueUsd: "-1" }])).toThrow("container 5 valueUsd cannot be negative");
    expect(() => carry([], [{ ...container, containerNumber: "" }])).toThrow(
      "container 5 is missing a container number"
    );
    expect(() => carry([])).toThrow("nothing to carry forward");
    expect(() => carry([row(1)], [], { ...accounts, stockOtwAccountId: 11 })).toThrow("must be distinct accounts");
  });
});

describe("Golden Coast and HADI accounts", () => {
  const names = { goldenCoastCompanyName: " Golden Coast ", hadiCompanyName: "HADI" };
  const definition = goldenCoastPhase13IntercompanyDefinitions(names).golden_coast_hadi;
  const account = (id: number, change: Partial<GoldenCoastPhase13LedgerRow> = {}): GoldenCoastPhase13LedgerRow => ({
    id,
    companyId: GC,
    code: definition.code,
    name: definition.name,
    accountType: "Intercompany",
    subType: definition.subType,
    isHidden: false,
    active: true,
    deletedAt: null,
    ...change,
  });
  const plan = (accounts: GoldenCoastPhase13LedgerRow[], companyId = GC) =>
    planGoldenCoastPhase13IntercompanyAccount({ companyId, definition, accounts });
  const status = (accounts: GoldenCoastPhase13LedgerRow[]) =>
    summarizeGoldenCoastPhase13IntercompanyAccount({ companyId: GC, definition, accounts });
  it("needs both company names", () => {
    expect(definition.name).toBe("HADI — Intercompany");
    expect(() => goldenCoastPhase13IntercompanyDefinitions({ ...names, hadiCompanyName: " " })).toThrow(
      "hadiCompanyName is required"
    );
  });
  it("prefers a live legacy account over a deleted canonical one", () => {
    const legacy = account(1, { subType: null, accountType: "Asset", isHidden: true });
    const deleted = account(2, { deletedAt: "2026-01-01", active: false });
    expect(plan([deleted, legacy])).toMatchObject({ action: "adopt", accountId: 1 });
    expect(plan([deleted, legacy]).repairs.map((r) => r.field)).toEqual(["accountType", "subType", "isHidden"]);
    expect(plan([deleted])).toMatchObject({ action: "repair", accountId: 2 });
    expect(plan([deleted]).repairs.map((r) => r.field)).toEqual(["active", "deletedAt"]);
    const deletedLegacy = account(3, { subType: "x", code: "other", deletedAt: "2026-01-01" });
    expect(plan([deletedLegacy])).toMatchObject({ action: "adopt", accountId: 3 });
    expect(plan([account(4)])).toMatchObject({ action: "none", repairs: [] });
    expect(plan([])).toMatchObject({ action: "create", accountId: null });
  });
  it("refuses duplicates and accounts of another company", () => {
    expect(() => plan([account(1), account(2)])).toThrow("2 active sp_hadi_intercompany accounts");
    const legacy = { subType: null };
    expect(() => plan([account(1, legacy), account(2, legacy)])).toThrow("multiple live legacy candidates");
    expect(() => plan([account(1, { companyId: 9 })])).toThrow("belongs to company 9, not company 4");
    expect(() => plan([], 0)).toThrow("companyId must be a positive integer");
  });
  it("reports the state of the account", () => {
    expect(status([])).toMatchObject({ status: "missing", accountId: null });
    expect(status([account(1)])).toMatchObject({ status: "ok", accountId: 1, issues: [] });
    expect(status([account(1, { isHidden: true })])).toMatchObject({ status: "needs_repair", accountId: 1 });
    expect(status([account(1), account(2)])).toMatchObject({ status: "ambiguous" });
  });
});
