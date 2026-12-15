/** Pure projection coverage for Phase 3. This suite is not a browser or API authorization test. */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnHeaderFilters, HeaderValue, createColumnHeaderContract } from "@shared/columnHeaderFilters";
import { purchaseColumns, saleColumns, locationColumns } from "../../client/src/pages/stockItemDetailColumnHeaders";
import {
  stockItemMonthColumns,
  stockItemVoucherColumns,
} from "../../client/src/pages/stock-item-history/stockItemHistoryColumnHeaders";
import {
  stockInSalesPeriodColumns,
  salesDetailColumns,
  stockInDetailColumns,
} from "../../client/src/pages/stock-in-sales-report/stockInSalesColumns";
import { stockOtwColumns } from "../../client/src/pages/stockotw/stockOtwColumnHeaders";

type Fixture = Readonly<Record<string, unknown>>;
type Pair = readonly [string, string];
type Projection = {
  fields: readonly string[];
  kinds: Record<string, HeaderKind>;
  values: Record<string, (row: Fixture) => HeaderValue>;
  contract: ReturnType<typeof createColumnHeaderContract<string>>;
};

/** Each expected pair is independently specified, in ascending order. */
function qualify(
  name: string,
  projection: unknown,
  rows: readonly [Fixture, Fixture],
  expected: Record<string, Pair>,
  forbidden: readonly string[] = []
) {
  const p = projection as Projection;
  describe(name, () => {
    it("matches the explicit eligible-field manifest and refuses unauthorized fields", () => {
      assert.deepEqual([...p.fields].sort(), Object.keys(expected).sort());
      for (const field of forbidden) {
        assert.equal(p.contract.isField(field), false, field);
        assert.equal(
          p.contract.parse(JSON.stringify({ filters: { [field]: { mode: "include", values: ["1"] } } })),
          null,
          field
        );
        assert.equal(p.contract.parse(JSON.stringify({ filters: {}, sort: { field, direction: "asc" } })), null, field);
      }
    });
    for (const [field, [a, b]] of Object.entries(expected)) {
      it(`${field}: raw values, include/exclude, empty selection, condition, sort and own facet`, () => {
        assert.deepEqual(rows.map(p.values[field]), [a, b]);
        const original = JSON.stringify(rows);
        const select = (mode: "include" | "exclude", values: HeaderValue[]): ColumnHeaderFilters<string> => ({
          filters: { [field]: { mode, values } },
        });
        const apply = (q: ColumnHeaderFilters<string>) => {
          const parsed = p.contract.parse(p.contract.encode(q) ?? undefined);
          assert.ok(parsed, field);
          return applyLoadedColumnHeaders(rows, parsed, p.values, p.kinds);
        };
        assert.deepEqual(apply(select("include", [a])), [rows[0]]);
        assert.deepEqual(apply(select("exclude", [a])), [rows[1]]);
        assert.deepEqual(apply(select("include", [])), []);
        assert.deepEqual(apply({ filters: {}, conditions: { [field]: { operator: "equals", value: b } } }), [rows[1]]);
        assert.deepEqual(apply({ filters: {}, sort: { field, direction: "asc" } }), rows);
        assert.deepEqual(apply({ filters: {}, sort: { field, direction: "desc" } }), [rows[1], rows[0]]);
        assert.deepEqual(loadedColumnFacet(rows, select("include", [a]), p.values, field, p.kinds), [a, b]);
        const dependent = p.fields.find((other) => other !== field);
        if (dependent)
          assert.deepEqual(loadedColumnFacet(rows, select("include", [a]), p.values, dependent, p.kinds), [
            expected[dependent][0],
          ]);
        assert.deepEqual(apply(p.contract.empty), rows);
        assert.equal(JSON.stringify(rows), original);
      });
    }
  });
}

qualify(
  "purchase drilldown",
  purchaseColumns,
  [
    { containerNumber: "C-01", quantity: "0", rate: "900" },
    { containerNumber: null, supplierName: "Supplier B", quantity: "12.50", rate: "999" },
  ],
  { container: ["C-01", "Supplier B"], quantity: ["0", "12.5"] },
  ["rate", "cost", "amount"]
);
qualify(
  "sales drilldown",
  saleColumns,
  [
    { saleDate: "2026-01-02T18:00:00Z", locationName: "Annex", quantity: "2", sellingPrice: "15.25", rate: "900" },
    { saleDate: "2026-02-02", locationName: "Warehouse", quantity: "12", sellingPrice: "25.50", rate: "999" },
  ],
  {
    date: ["2026-01-02", "2026-02-02"],
    location: ["Annex", "Warehouse"],
    quantity: ["2", "12"],
    rate: ["15.25", "25.5"],
  },
  ["cost", "profit"]
);
qualify(
  "stock item location drilldown",
  locationColumns,
  [
    { locationName: "Annex", quantity: "-2", averageRate: "900", totalValue: "1800" },
    { locationName: "Warehouse", quantity: "10", averageRate: "999", totalValue: "9990" },
  ],
  { location: ["Annex", "Warehouse"], quantity: ["-2", "10"] },
  ["averageRate", "totalValue", "rate", "value"]
);

qualify(
  "monthly stock history",
  stockItemMonthColumns,
  [
    {
      monthName: "January",
      inwardQty: 0,
      inwardValue: 0,
      outwardQty: 1,
      outwardValue: 8,
      closingQty: 5,
      closingValue: 50,
    },
    {
      monthName: "March",
      inwardQty: 10,
      inwardValue: 100,
      outwardQty: 3,
      outwardValue: 30,
      closingQty: 12,
      closingValue: 120,
    },
  ],
  {
    month: ["January", "March"],
    inwardQty: ["0", "10"],
    inwardValue: ["0", "100"],
    outwardQty: ["1", "3"],
    outwardValue: ["8", "30"],
    closingQty: ["5", "12"],
    closingValue: ["50", "120"],
  }
);
qualify(
  "monthly voucher history",
  stockItemVoucherColumns,
  [
    {
      date: "2026-01-02",
      particulars: "Annex",
      vchType: "Adjustment",
      inwardQty: 1,
      inwardRate: 2,
      inwardValue: 2,
      outwardQty: 3,
      outwardRate: 9,
      outwardValue: 27,
      isPOS: true,
      posSellingRate: 35,
      posSellingValue: 105,
      closingQty: 5,
      closingRate: 10,
      closingValue: 50,
    },
    {
      date: "2026-01-03",
      particulars: "Warehouse",
      vchType: "Sale",
      inwardQty: 4,
      inwardRate: 5,
      inwardValue: 20,
      outwardQty: 6,
      outwardRate: 40,
      outwardValue: 240,
      isPOS: false,
      posSellingRate: 999,
      posSellingValue: 9999,
      closingQty: 12,
      closingRate: 12,
      closingValue: 144,
    },
  ],
  {
    date: ["2026-01-02", "2026-01-03"],
    particulars: ["Annex", "Warehouse"],
    vchType: ["Adjustment", "Sale"],
    inwardQty: ["1", "4"],
    inwardRate: ["2", "5"],
    inwardValue: ["2", "20"],
    outwardQty: ["3", "6"],
    outwardRate: ["35", "40"],
    outwardValue: ["105", "240"],
    closingQty: ["5", "12"],
    closingRate: ["10", "12"],
    closingValue: ["50", "144"],
  }
);

for (const grouping of ["monthly", "daily"] as const) {
  const keys: Pair = grouping === "monthly" ? ["2026-01", "2026-02"] : ["2026-01-02", "2026-02-02"];
  qualify(
    `stock-flow ${grouping} periods`,
    stockInSalesPeriodColumns(grouping, "Period"),
    [
      { periodKey: keys[0], openingStockQty: 0, stockInQty: 2, stockOutQty: 1, closingStockQty: 1, totalSales: 900 },
      { periodKey: keys[1], openingStockQty: 1, stockInQty: 10, stockOutQty: 3, closingStockQty: 8, totalSales: 999 },
    ],
    { period: keys, opening: ["0", "1"], stockIn: ["2", "10"], stockOut: ["1", "3"], inHand: ["1", "8"] },
    ["stockValue", "sales", "profit", "totalSales"]
  );
}
qualify(
  "grouped stock-in",
  stockInDetailColumns,
  [
    { stockItemName: "Cotton", quantity: 0, averageRate: 900, value: 900 },
    { stockItemName: "Denim", quantity: 12, averageRate: 999, value: 999 },
  ],
  { item: ["Cotton", "Denim"], qty: ["0", "12"] },
  ["date", "location", "container", "rate", "value"]
);
qualify(
  "grouped sales",
  salesDetailColumns,
  [
    { stockItemName: "Cotton", quantity: 2, activityDate: "2026-01-02T18:00:00Z", profit: 900 },
    { stockItemName: "Denim", quantity: 12, activityDate: "2026-02-02", profit: 999 },
  ],
  { date: ["2026-01-02", "2026-02-02"], item: ["Cotton", "Denim"], qty: ["2", "12"] },
  ["location", "rate", "value", "profit"]
);

const otwRows: readonly [Fixture, Fixture] = [
  {
    stockItemName: "Cotton",
    gradeName: "A",
    categoryName: "Fabric",
    totalQuantity: 3,
    containerCount: 1,
    containers: [{ supplierName: "Acme" }],
    totalCost: 17.25,
  },
  {
    stockItemName: "Denim",
    gradeName: "B",
    categoryName: "Textile",
    totalQuantity: 12,
    containerCount: 2,
    containers: [{ supplierName: "Bolt" }, { supplierName: "Co" }],
    totalCost: 42.5,
  },
];
const otwExpected: Record<string, Pair> = {
  item: ["Cotton", "Denim"],
  grade: ["A", "B"],
  category: ["Fabric", "Textile"],
  qty: ["3", "12"],
  containers: ["1", "2"],
  supplier: ["Acme", "Bolt +1"],
};
qualify("OTW restricted projection", stockOtwColumns(false), otwRows, otwExpected, ["cost", "rate"]);
qualify("OTW authorized projection", stockOtwColumns(true), otwRows, { ...otwExpected, cost: ["17.25", "42.5"] });

it("distinguishes blank quantities from numeric zero in purchase and location accessors", () => {
  const purchase: Parameters<typeof purchaseColumns.values.quantity>[0] = {
    poNumber: "PO-1",
    poDate: "2026-01-02",
    supplierName: "Acme",
    containerNumber: null,
    quantity: "1",
    rate: "1",
    amount: "1",
  };
  const location: Parameters<typeof locationColumns.values.quantity>[0] = {
    locationId: 1,
    locationName: "Main",
    locationCode: "M",
    quantity: "1",
    averageRate: "1",
    totalValue: "1",
  };
  // Loaded rows are JSON: the quantity can arrive null, blank or non-numeric.
  const readers = [
    (loaded: Record<string, unknown>) => purchaseColumns.values.quantity({ ...purchase, ...loaded }),
    (loaded: Record<string, unknown>) => locationColumns.values.quantity({ ...location, ...loaded }),
  ];
  for (const quantity of readers) {
    assert.equal(quantity({ quantity: null }), null);
    assert.equal(quantity({ quantity: "" }), null);
    assert.equal(quantity({ quantity: "0" }), "0");
    assert.equal(quantity({ quantity: "not a number" }), null);
  }
});
