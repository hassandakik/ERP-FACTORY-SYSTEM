import { expect, it } from "vitest";
import {
  buildStockGroupOverviewExport,
  stockGroupOverviewColumns,
} from "@/pages/location-inventory/stockGroupOverviewHeaders";
import type { StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";

function group(groupId: number, totalQuantity: number, itemCount: number): StockGroupSummary {
  return {
    groupId,
    groupCode: "SAMPLE",
    groupName: `Group ${groupId}`,
    totalQuantity,
    totalValue: 999,
    averageRate: 800,
    itemCount,
    items: [],
  };
}

it("matches signed quantities across the full group set and exports only the visible summary in order", () => {
  const columns = stockGroupOverviewColumns;
  const groups = Array.from({ length: 507 }, (_, i) => group(i + 1, 2, 1)).concat([
    group(508, -2.25, 4),
    group(509, -4.5, 2),
    group(510, 0, 7),
  ]);
  const visible = applyLoadedColumnHeaders(
    groups,
    {
      filters: {},
      conditions: { quantity: { operator: "lte", value: "-1" } },
      sort: { field: "quantity", direction: "asc" },
    },
    columns.values,
    columns.kinds
  );
  expect(visible.map((row) => row.groupId)).toEqual([509, 508]);
  const exportData = buildStockGroupOverviewExport(visible);
  expect(exportData.columns.map((column) => column.header)).toEqual(["Name", "Items", "Total Qty (BL)"]);
  expect(exportData.rows).toEqual([
    { name: "Group 509", items: 2, quantity: -4.5 },
    { name: "Group 508", items: 4, quantity: -2.25 },
  ]);
  expect(exportData.footer).toEqual(["TOTAL", 6, -6.75]);
  expect(groups[507].totalValue).toBe(999);
});

it("combines item-count criteria and literal group-name matching", () => {
  const columns = stockGroupOverviewColumns;
  const rows = [group(1, 0, 4), { ...group(2, 3, 4), groupName: "Group 100%" }, group(3, -2, 1)];
  const visible = applyLoadedColumnHeaders(
    rows,
    { filters: {}, conditions: { name: { operator: "contains", value: "%" }, items: { operator: "gte", value: "4" } } },
    columns.values,
    columns.kinds
  );
  expect(visible).toEqual([rows[1]]);
});
