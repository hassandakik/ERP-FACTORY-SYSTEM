import { defined } from "@shared/defined";
import React from "react";
import { screen, within, waitFor } from "@testing-library/react";
import { readFromBuffer } from "@/lib/excelHelper";
import { afterEach, beforeEach, vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import CombinedInventory from "@/pages/stockotw/CombinedInventory";
import { renderPage, respond } from "../pageHarness";

const exported = { calls: [] as Blob[] };
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
beforeEach(() => {
  exported.calls = [];
  URL.createObjectURL = vi.fn((blob: Blob) => {
    exported.calls.push(blob);
    return "blob:combined-inventory-test";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.restoreAllMocks();
});

const rows = [
  {
    inventoryId: 1,
    stockItemId: 11,
    stockItemName: "Cotton",
    stockItemCode: "C",
    quantity: "7",
    averageRate: "11",
    totalValue: "77",
    stockGroupId: 3,
    stockGroupName: "Bales",
  },
  {
    inventoryId: 2,
    stockItemId: 12,
    stockItemName: "Denim",
    stockItemCode: "D",
    quantity: "3",
    averageRate: "42",
    totalValue: "126",
    stockGroupId: 4,
    stockGroupName: "Fabric",
  },
];
function open(hidden: string[] | null, data = rows) {
  return renderPage(<CombinedInventory />, {
    route: "/stock-otw",
    role: "Normal User",
    api: (api) =>
      api
        .get(
          "/api/my-erp-pages",
          hidden === null
            ? respond(500, { message: "unavailable" })
            : { fullAccess: false, pageKeys: ["stock_otw"], hiddenErpCostFields: hidden }
        )
        .get("/api/excel-export/appearance", { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" })
        .get("/api/containers", [])
        .get("/api/inventory", ({ query }) => {
          const page = Number(query.get("page"));
          const pageSize = Number(query.get("pageSize"));
          return {
            data: data.slice((page - 1) * pageSize, page * pageSize),
            page,
            pageSize,
            total: data.length,
            totalPages: Math.ceil(data.length / pageSize),
          };
        }),
  });
}
async function selectOnly(page: ReturnType<typeof open>, id: string, label: string, option: string) {
  await page.user.click(await screen.findByTestId(id));
  const dialog = await screen.findByRole("dialog", { name: label + " column filter" });
  await page.user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
  await page.user.type(within(dialog).getByRole("textbox", { name: "Search " + label + " values" }), option);
  await page.user.click(await within(dialog).findByRole("checkbox", { name: option }));
  await page.user.click(within(dialog).getByRole("button", { name: "Apply" }));
}
async function cells() {
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(exported.calls[0]);
  });
  const workbook = await readFromBuffer(bytes);
  const values: unknown[] = [];
  defined(workbook.getWorksheet("Combined Inventory"), "...ok.getWorksheet('Combined Inventory')").eachRow((row) =>
    row.eachCell((cell) => {
      values.push(cell.value);
    })
  );
  return values;
}
it.each([[["stock_rates"]], [["container_costs"]], [["hide_export_cost_price"]], [null]] as [string[] | null][])(
  "does not expose cost filters, amounts or workbook columns when grant is restricted or unresolved: %j",
  async (hidden) => {
    const page = open(hidden);
    await screen.findByTestId("row-group-3");
    expect(screen.queryByTestId("combined-groups-desktop-value")).toBeNull();
    expect(screen.queryByText("$ 203")).toBeNull();
    await page.user.click(screen.getByTestId("button-view-all"));
    await screen.findByTestId("combined-items-desktop-name");
    expect(screen.queryByTestId("combined-items-desktop-rate")).toBeNull();
    expect(screen.queryByTestId("combined-items-desktop-value")).toBeNull();
    expect(screen.queryByText("$ 126")).toBeNull();
    await page.user.click(screen.getByTestId("button-export-excel"));
    await waitFor(() => expect(exported.calls).toHaveLength(1));
    expect(await cells()).not.toContain("Avg Rate");
    expect(await cells()).not.toContain("Total Value");
    expect(await cells()).not.toContain(126);
    expect(await cells()).toContain("Cotton");
    expect(await cells()).toContain("Denim");
  }
);
it("never offers cost facets with full cost access and keeps the complete original export", async () => {
  const page = open([]);
  await screen.findByTestId("combined-groups-desktop-group");
  expect(screen.queryByTestId("combined-groups-desktop-value")).toBeNull();
  await page.user.click(screen.getByTestId("button-view-all"));
  await screen.findByTestId("combined-items-desktop-name");
  // Amounts are shown to an authorized user, but are never filter options.
  expect(screen.getAllByText("Avg Rate").length).toBeGreaterThan(0);
  expect(screen.queryByTestId("combined-items-desktop-rate")).toBeNull();
  expect(screen.queryByTestId("combined-items-desktop-value")).toBeNull();
  await selectOnly(page, "combined-items-desktop-name", "Item Name", "Denim");
  expect(screen.queryAllByTestId("row-combined-11")).toHaveLength(0);
  expect(screen.getAllByTestId("row-combined-12")).toHaveLength(2);
  // Stats, footer and export keep the search/group scope, not the column rules.
  expect(screen.getByTestId("stat-total")).toHaveTextContent("10");
  expect(screen.getAllByText(/^Total \(2 items\)$/).length).toBeGreaterThan(0);
  await page.user.click(screen.getByTestId("button-export-excel"));
  await waitFor(() => expect(exported.calls).toHaveLength(1));
  expect(await cells()).toEqual(expect.arrayContaining(["Cotton", "Denim", "Avg Rate", "Total Value", 77, 126]));
});
it("loads every inventory page before enabling facets and includes rows beyond the first page", async () => {
  // 260 rows: a 100-row preview, then two complete 250-row pages for the rules.
  const data = Array.from({ length: 260 }, (_, i) => ({
    ...rows[0],
    inventoryId: i + 1,
    stockItemId: i + 101,
    stockItemName: "Product " + (i + 1),
  }));
  const page = open([], data);
  await screen.findByText("Load all inventory for filters");
  expect(screen.getByText(/Showing first 100 of 260 inventory rows/)).toBeInTheDocument();
  await page.user.click(screen.getByTestId("button-view-all"));
  expect(screen.queryByTestId("combined-items-desktop-name")).toBeNull();
  await page.user.click(screen.getByRole("button", { name: "Load all inventory for filters" }));
  await selectOnly(page, "combined-items-desktop-name", "Item Name", "Product 260");
  expect(screen.getAllByTestId("row-combined-360")).toHaveLength(2);
  expect(screen.queryAllByTestId("row-combined-101")).toHaveLength(0);
  expect(screen.queryByText(/Showing first/)).toBeNull();
  const pages = page.api
    .callsTo("GET", "/api/inventory")
    .map((call) => call.query.get("page") + "/" + call.query.get("pageSize"));
  expect(pages).toEqual(expect.arrayContaining(["1/100", "1/250", "2/250"]));
}, 60000);

it("qualifies every group and item quantity/name header with original totals unchanged", async () => {
  const page = open([]);
  await screen.findByTestId("combined-groups-desktop-group");
  for (const [id, label, value] of [
    ["group", "Stock Group", "Fabric"],
    ["inHand", "In-Hand Qty", "3"],
    ["total", "Total Qty", "3"],
  ]) {
    await selectOnly(page, "combined-groups-desktop-" + id, label, value);
    expect(screen.queryByTestId("row-group-3")).toBeNull();
    expect(screen.getByTestId("row-group-4")).toBeInTheDocument();
    expect(screen.getByTestId("stat-total")).toHaveTextContent("10");
    expect(screen.getByTestId("total-combined-qty")).toHaveTextContent("10");
    await page.user.click(screen.getByRole("button", { name: "Clear all column filters" }));
  }
  for (const [id, label, value] of [
    ["items", "Items", "1"],
    ["otw", "OTW Qty", "0"],
  ]) {
    await selectOnly(page, "combined-groups-desktop-" + id, label, value);
    expect(screen.getByTestId("row-group-3")).toBeInTheDocument();
    expect(screen.getByTestId("row-group-4")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear all column filters" }));
  }
  await page.user.click(screen.getByTestId("button-view-all"));
  for (const [id, label, value] of [
    ["name", "Item Name", "Denim"],
    ["group", "Stock Group", "Fabric"],
    ["inHand", "In-Hand Qty", "3"],
    ["total", "Total Qty", "3"],
  ]) {
    await selectOnly(page, "combined-items-desktop-" + id, label, value);
    expect(screen.queryAllByTestId("row-combined-11")).toHaveLength(0);
    expect(screen.getAllByTestId("row-combined-12")).toHaveLength(2);
    expect(screen.getByTestId("stat-total")).toHaveTextContent("10");
    await page.user.click(screen.getByRole("button", { name: "Clear all column filters" }));
  }
  await selectOnly(page, "combined-items-desktop-otw", "OTW Qty", "0");
  expect(screen.getAllByTestId("row-combined-11")).toHaveLength(2);
  expect(screen.getAllByTestId("row-combined-12")).toHaveLength(2);
  expect(page.writes()).toEqual([]);
}, 60000);
