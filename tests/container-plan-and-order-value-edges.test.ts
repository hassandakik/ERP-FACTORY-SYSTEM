import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildCustomerPackingList,
  buildPlanAllocationSummary,
  type ExistingAllocation,
} from "../shared/containerCustomerAllocation";
import { buildContainerOptimizationPlan, packLinesIntoContainers } from "../shared/containerOptimizer";
import { financialErpStockRowValue } from "../shared/financialErpStockValue";
import { poTotals } from "../shared/freshStartPo";
import { banner, groupAccounts, type PositionExportAccount } from "../shared/groupAccounts";

describe("container allocation", () => {
  const allocation = (
    id: number,
    customerId: number,
    articleCode: string,
    change: Partial<ExistingAllocation> = {}
  ): ExistingAllocation => ({
    id,
    containerId: 1,
    customerId,
    customerName: customerId === 5 ? "" : "Beta",
    orderId: null,
    articleCode,
    productName: "",
    allocatedQty: 2,
    ...change,
  });
  it("names products by code and unknown customers by number", () => {
    const line = (articleCode: string, productName = "") => ({ articleCode, productName, plannedQty: 3 });
    const summary = buildPlanAllocationSummary({
      containers: [
        {
          containerId: 1,
          containerName: "C1",
          position: 1,
          lines: [line("B2", "Same"), line("B1", "Same"), line("A")],
        },
      ],
      allocations: [
        allocation(1, 5, "A"),
        allocation(2, 6, "B1", { productName: "Same" }),
        allocation(3, 6, "B2", { productName: "Same" }),
      ],
      demand: [],
    });
    expect(summary.containers[0].products.map((p) => [p.articleCode, p.productName, p.unallocatedQty])).toEqual([
      ["A", "A", 1],
      ["B1", "Same", 1],
      ["B2", "Same", 1],
    ]);
    const byId = new Map(summary.customers.map((c) => [c.customerId, c]));
    expect(byId.get(5)).toMatchObject({ customerName: "Customer 5", allocatedQty: 2, overAllocatedQty: 2 });
    expect(byId.get(6)?.products.map((p) => p.articleCode)).toEqual(["B1", "B2"]);
  });
  it("gives each customer its own bales in customer then article order", () => {
    const bale = (articleCode: string, baleCode: string, weightKg: number) => ({ articleCode, baleCode, weightKg });
    const container = (containerId: number) => ({
      containerId,
      containerName: `C${containerId}`,
      position: 1,
      allocations: [
        { customerId: 6, articleCode: "B", productName: "Zed", allocatedQty: 1 },
        { customerId: 6, articleCode: "A", productName: "", allocatedQty: 1 },
        { customerId: 5, articleCode: "A", productName: "", allocatedQty: 1 },
      ],
      assignments: [bale("A", "a2", 20), bale("A", "a1", 10), bale("B", "b1", Number.NaN)],
    });
    const list = buildCustomerPackingList({ customerId: 6, containers: [container(2), container(1)] });
    expect(list.containers.map((c) => c.containerId)).toEqual([1, 2]);
    expect(list.containers[0].lines).toEqual([
      { articleCode: "A", productName: "A", allocatedQty: 1, assignedQty: 1, baleCodes: ["a2"], weightKg: 20 },
      { articleCode: "B", productName: "Zed", allocatedQty: 1, assignedQty: 1, baleCodes: ["b1"], weightKg: 0 },
    ]);
    expect(list).toMatchObject({ totalQty: 4, totalWeightKg: 40 });
  });
});

describe("container optimizer", () => {
  it("adds repeated demand and names unnamed customers and products", () => {
    const demand = (customerId: number, articleCode: string, demandQty: number, customerName = "") => ({
      customerId,
      customerName,
      orderId: null,
      articleCode,
      productName: "",
      demandQty,
    });
    const plan = buildContainerOptimizationPlan({
      capacityBales: 10,
      stock: [
        { articleCode: "A", productName: "", availableQty: 4 },
        { articleCode: "A", productName: "", availableQty: 8 },
        { articleCode: "C", productName: "Cap", availableQty: 5 },
        { articleCode: "D", productName: "Dress", availableQty: 5 },
      ],
      demand: [
        demand(1, "A", 6),
        demand(1, "A", 4),
        demand(2, "A", 0),
        demand(2, "Z", 3, "Beta"),
        demand(2, "Y", 1, "Beta"),
        demand(3, "Z", 1, "Alpha"),
      ],
    });
    expect(plan.containers[0]).toMatchObject({
      kind: "CUSTOMER",
      customerName: "Customer 1",
      lines: [{ articleCode: "A", productName: "A", qty: 10 }],
    });
    expect(plan.unservedDemand.map((d) => [d.customerName, d.articleCode])).toEqual([
      ["Alpha", "Z"],
      ["Beta", "Y"],
      ["Beta", "Z"],
    ]);
    expect(
      plan.containers
        .slice(1)
        .flatMap((c) => c.lines)
        .map((l) => [l.articleCode, l.qty])
    ).toEqual([
      ["C", 5],
      ["D", 5],
      ["A", 2],
    ]);
  });
  it("joins the same product within one container", () => {
    const line = (qty: number) => ({ articleCode: "A", productName: "A", qty });
    expect(packLinesIntoContainers([line(2), line(3)], 4)).toEqual([[line(4)], [line(1)]]);
  });
});

describe("stock value of one row", () => {
  it.each([
    ["5", "12.50", false, "12.5"],
    ["-5", "-12.50", false, "-12.5"],
    ["5", "-12.50", false, "0"],
    ["-5", "12.50", false, "0"],
    ["0", "12.50", false, "0"],
    [null, "12.50", false, "0"],
    ["5", null, false, "0"],
    ["5", "12.50", true, "0"],
  ])("counts quantity %s worth %s (factory mirror %s) as %s", (quantity, value, mirror, expected) => {
    expect(financialErpStockRowValue(quantity, value, mirror).toString()).toBe(expected);
  });
  it("treats a row as no mirror unless told", () => {
    expect(financialErpStockRowValue(1, 2).toString()).toBe("2");
  });
});

describe("purchase order totals", () => {
  const invoice = {
    id: 1,
    companyId: 1,
    goodsOtwVoucherId: null,
    invoiceTotalUsd: "0",
    discountPct: "10",
    freightEstimateUsd: "5",
    surchargeUsd: "1",
    fumigationUsd: "2",
    documentChargesUsd: "3",
  };
  const row = { id: 1, stockItemId: 4, qty: "10", unitRateUsd: "2" };
  it("discounts the goods and adds the charges", () => {
    expect(poTotals(invoice, [row])).toEqual({
      lines: [{ rate: "1.8000", amount: "18.00" }],
      quantity: "10",
      items: "18.00",
      charges: "11.00",
      total: "29.00",
    });
  });
  it.each<[string, Partial<typeof invoice>, (typeof row)[]]>([
    ["no rows", {}, []],
    ["over 100 rows", {}, Array.from({ length: 101 }, () => row)],
    ["a discount over the price", { discountPct: "101" }, [row]],
    ["a negative discount", { discountPct: "-1" }, [row]],
    ["a row without an item", {}, [{ ...row, stockItemId: 0 }]],
    ["no quantity", {}, [{ ...row, qty: "0" }]],
    ["an unreadable price", {}, [{ ...row, unitRateUsd: "x" }]],
    ["nothing to pay", { discountPct: "100", freightEstimateUsd: "-11" }, [row]],
    ["an amount over the limit", { freightEstimateUsd: "1e12" }, [row]],
  ])("gives no total for %s", (_name, change, rows) => {
    expect(poTotals({ ...invoice, ...change }, rows)).toBeNull();
  });
});

describe("net position groups", () => {
  const account = (id: number | undefined, value: number, category = ""): PositionExportAccount => ({
    id,
    name: `A${id}`,
    code: "",
    category,
    value,
  });
  const node = (
    key: string,
    type: "group" | "ledger",
    parentKey: string | null,
    order: number,
    name: string | null = null
  ) => ({ key, type, name, parentKey, order });
  it("puts saved groups first and the rest by size", () => {
    const { groups, difference } = groupAccounts(
      [account(1, 5, "Cash"), account(3, 1), account(2, 2, "Cash"), account(9, -50, "Loans"), account(undefined, 7)],
      [
        node("g", "group", null, 1),
        node("ledger:1", "ledger", "g", 9),
        node("ledger:2", "ledger", "g", 3),
        node("ledger:3", "ledger", "gone", 1),
      ],
      -30
    );
    expect(groups.map((g) => [g.id, g.name, g.rows.map((r) => r.value)])).toEqual([
      [1, "Cash", [2, 5]],
      [2, "Loans", [-50]],
      [3, "Other", [1, 7]],
      [4, "Source reconciliation (not an account)", [5]],
    ]);
    expect(difference).toBe(5);
    expect(() => groupAccounts([account(1, Number.NaN)], [], 0)).toThrow("Invalid Net Position balance");
  });
  it("writes a one-column banner without merging", () => {
    const sheet = new ExcelJS.Workbook().addWorksheet("s");
    banner(sheet, 1, 2, 2, "Title", "FF000000");
    banner(sheet, 2, 1, 3, "Wide", "FF000000");
    expect(sheet.getCell("B1").value).toBe("Title");
    expect(sheet.getCell("B1").isMerged).toBe(false);
    expect(sheet.getCell("C2").isMerged).toBe(true);
  });
});
