import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../server/lib/money";
import {
  rewindFactoryTable,
  type FactoryChange,
  type FactoryState,
} from "../server/services/reports/stock-summary-profitability/factoryHistory";
import { baleSnapshot } from "../server/services/reports/stock-summary-profitability/factoryBaleStock";
import { factoryBaleLines } from "../server/services/reports/stock-summary-profitability/factoryBaleLines";
import {
  factoryLotLines,
  rawLot,
  type LotKind,
} from "../server/services/reports/stock-summary-profitability/factoryLotLines";
import { reportRows, totalRows } from "../server/services/reports/stock-summary-profitability/reportTotals";

const bale = (over: FactoryState = {}): FactoryState => ({
  ...{ status: "IN_STOCK", deleted_at: null, total_cost: "40", product_id: "3", article_code: "A3" },
  ...{ product_name: "Mixed coats", category: "Coats", waste_dispatch_id: null },
  ...over,
});
const order = (over: FactoryState = {}): FactoryState => ({
  ...{ status: "FINALIZED", deleted_at: null, invoice_number: "INV-1", finalized_at: "2026-12-10 09:00:00" },
  ...over,
});
const change = (recordId: number, op: FactoryChange["op"], over: Partial<FactoryChange> = {}): FactoryChange => ({
  ...{ recordId, op, day: "2026-12-10", afterPeriod: false, before: null },
  ...over,
});
type Rows = Record<number, FactoryState>;
const table = (rows: Rows, changes: FactoryChange[] = []) =>
  rewindFactoryTable(new Map(Object.entries(rows).map(([id, state]) => [Number(id), state])), changes);

function factory(bales: ReturnType<typeof table>, lines = table({}), orders = table({}), posSales = new Map()) {
  const data = factoryBaleLines({
    ...{ factoryName: "Factory", startDate: "2026-12-01", endDate: "2026-12-31", timeZone: "Asia/Beirut" },
    opening: baleSnapshot(bales.opening, lines.opening, orders.opening),
    closing: baleSnapshot(bales.closing, lines.closing, orders.closing),
    orders: orders.closing,
    steps: bales.steps,
    posSales,
  });
  return {
    categories: data.lines.map((line) => line.category),
    lines: data.lines,
    totals: totalRows(reportRows(12, data)),
  };
}

describe("factory history", () => {
  it("undoes changes after the period for the closing and those within it for the opening", () => {
    const { opening, closing, steps } = table({ 1: { used: "9" }, 2: { used: "0" } }, [
      change(1, "U", { before: { used: "2" } }),
      change(2, "I"),
      change(1, "U", { before: { used: "5" }, afterPeriod: true }),
    ]);
    expect(closing.get(1)).toEqual({ used: "5" });
    expect(opening).toEqual(new Map([[1, { used: "2" }]]));
    expect(steps.map((step) => [step.before, step.after])).toEqual([
      [{ used: "2" }, { used: "5" }],
      [null, { used: "0" }],
    ]);
  });

  it("brings back a deleted row and refuses a history with a gap", () => {
    expect(table({}, [change(1, "D", { before: { used: "1" } })]).opening.get(1)).toEqual({ used: "1" });
    expect(() => table({}, [change(1, "U", { before: { used: "1" } })])).toThrow("STOCK_REPORT_FACTORY_HISTORY");
  });
});

describe("factory bales", () => {
  const onOrder = { 1: { order_id: "9", bale_id: "1", price_used: "55" } };

  it("sells a bale when its order is invoiced", () => {
    const orders = table({ 9: order() }, [change(9, "U", { before: { status: "OPEN", finalized_at: null } })]);
    const { totals, lines } = factory(table({ 1: bale({ status: "SOLD" }) }), table(onOrder), orders);
    expect(lines).toMatchObject([
      { category: "sale", day: "2026-12-10", document: { kind: "factory-order", id: 9, label: "INV-1" } },
    ]);
    expect(totals.opening.value).toBe("40");
    expect(totals.closing.value).toBe("0");
    expect(totals.sales).toMatchObject({ netSales: "55", costOfGoodsSold: "40", grossProfit: "15" });
  });

  it("keeps a bale on an unfinished order in stock", () => {
    const orders = table({ 9: order({ status: "OPEN" }) });
    const { totals, categories } = factory(table({ 1: bale({ status: "SOLD" }) }), table(onOrder), orders);
    expect(categories).toEqual([]);
    expect(totals.closing.value).toBe("40");
  });

  it("counts a bale made and sold in the period both in and out", () => {
    const { categories, totals } = factory(
      table({ 1: bale({ status: "SOLD" }) }, [change(1, "I")]),
      table(onOrder, [change(1, "I")]),
      table({ 9: order() }, [change(9, "I")])
    );
    expect(categories).toEqual(["production", "sale"]);
    expect(totals.closing.value).toBe("0");
  });

  it("takes a cancelled invoice back out of the sales", () => {
    const orders = table({ 9: order({ status: "CANCELLED" }) }, [change(9, "U", { before: { status: "FINALIZED" } })]);
    const { categories, totals } = factory(table({ 1: bale() }), table(onOrder), orders);
    expect(categories).toEqual(["sale-cancelled"]);
    expect(totals.sales.netSales).toBe("-55");
    expect(totals.closing.value).toBe("40");
  });

  it("names why a bale left without an invoice, and never calls it a sale", () => {
    const left = (over: FactoryState) =>
      factory(table({ 1: bale(over) }, [change(1, "U", { before: { status: "IN_STOCK", deleted_at: null } })]));
    expect(left({ status: "DISPATCHED" }).categories).toEqual(["dispatch"]);
    expect(left({ status: "REPACKED" }).categories).toEqual(["repacked"]);
    expect(left({ deleted_at: "2026-12-10" }).categories).toEqual(["removed"]);
    expect(left({ status: "SOLD" })).toMatchObject({
      categories: ["sold-without-invoice"],
      totals: { sales: { netSales: "0" }, outwards: { value: "40" } },
    });
  });

  it("shows a changed bale cost as an adjustment", () => {
    const { totals } = factory(table({ 1: bale() }, [change(1, "U", { before: { total_cost: "30" } })]));
    expect([totals.opening.value, totals.adjustments.value, totals.closing.value]).toEqual(["30", "10", "40"]);
  });
});

describe("factory raw material", () => {
  const raw: LotKind = {
    ...{ key: "raw", received: "raw-received", used: "raw-used", reverse: "raw-put-back", document: "raw-material" },
    lot: rawLot,
    place: (itemId) => ({
      ...{ itemId, itemKind: "raw", locationId: null, locationName: "Factory", code: "C1", name: "Container 1" },
      ...{ groupName: "raw", uom: "KG" },
    }),
  };
  const lot = (used: string, cost: string | null = "0.5"): FactoryState => ({
    ...{ received_kg: "1000", used_kg: used, cost_per_kg_usd: cost, deleted_at: null },
  });
  const run = (rows: Rows, changes: FactoryChange[]) => {
    const data = factoryLotLines(raw, table(rows, changes));
    return { categories: data.lines.map((line) => line.category), totals: totalRows(reportRows(12, data)) };
  };

  it("values receipts and use at the cost of the lot", () => {
    const { categories, totals } = run({ 1: lot("300") }, [
      change(1, "I"),
      change(1, "U", { before: { used_kg: "0" } }),
    ]);
    expect(categories).toEqual(["raw-received", "raw-used"]);
    expect([totals.inwards.value, totals.outwards.value, totals.closing.value]).toEqual(["500", "150", "350"]);
  });

  it("has nothing left, not less than nothing, of a lot used beyond its weight", () => {
    const { totals } = run({ 1: lot("1100") }, [change(1, "U", { before: { used_kg: "900" } })]);
    expect([totals.opening.value, totals.outwards.value, totals.adjustments.value, totals.closing.value]).toEqual([
      ...["50", "100", "50", "0"],
    ]);
  });

  it("shows a cost entered later as a value change", () => {
    const { totals } = run({ 1: lot("0") }, [change(1, "U", { before: { cost_per_kg_usd: null } })]);
    expect([totals.opening.value, totals.adjustments.value, totals.closing.value]).toEqual(["0", "500", "500"]);
    expect(new MoneyDecimal(totals.closing.quantities[0].quantity).toNumber()).toBe(1000);
  });
});
