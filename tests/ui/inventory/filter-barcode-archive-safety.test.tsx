import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import BarcodeManager from "@/pages/barcode-manager/BarcodeManager";
import OrphanedRecords from "@/pages/orphaned-records/OrphanedRecords";

const barcode = (id: number, printed: boolean, used = false, companyId = 1) => ({
  id,
  companyId,
  barcode: "CODE-" + id,
  printed,
  used,
  category: null,
  grade: null,
  origin: null,
  createdAt: "2026-11-01T12:00:00Z",
});
const archive = (id: number, group: string, qty: string) => ({
  id,
  companyId: 1,
  locationId: 1,
  stockGroupId: id,
  locationName: "Main",
  stockGroupName: group,
  totalQuantity: qty,
  totalValue: "123.45",
  itemCount: 2,
  archivedBy: "test-user",
  archivedAt: "2026-11-01T12:00:00Z",
  restoredAt: null,
  deletedAt: null,
  notes: null,
});
type Page = ReturnType<typeof renderPage>;
async function choose(page: Page, id: string, label: string, option: string) {
  await page.user.click(await screen.findByTestId(id));
  const dialog = await screen.findByRole("dialog", { name: label + " column filter" });
  await page.user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(dialog).getByRole("checkbox", { name: option }));
  await page.user.click(within(dialog).getByRole("button", { name: "Apply" }));
}

it("clears barcode selections on rule change and filters used rows beyond the first ten", async () => {
  const rows = [
    barcode(1, false),
    barcode(2, true),
    ...Array.from({ length: 12 }, (_, i) => barcode(i + 11, true, true)),
  ];
  const page = renderPage(<BarcodeManager />, {
    route: "/barcode-manager",
    role: "Admin",
    api: (api) => api.get("/api/pending-barcodes", rows),
  });
  await page.user.click(await screen.findByTestId("checkbox-select-all"));
  expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("2");
  await choose(page, "barcode-pending-desktop-status", "Status", "Not Printed");
  expect(screen.queryByTestId("button-delete-selected")).toBeNull();
  expect(screen.queryAllByTestId("row-barcode-2")).toHaveLength(0);
  await page.user.click(screen.getByTestId("checkbox-select-all"));
  expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("1");
  await choose(page, "barcode-used-desktop-barcode", "Barcode", "CODE-22");
  expect(screen.getByText("CODE-22")).toBeInTheDocument();
  expect(screen.queryByText("CODE-11")).toBeNull();
  expect(page.writes()).toEqual([]);
});

it("rejects cross-company barcode payloads without offering print or selection", async () => {
  renderPage(<BarcodeManager />, {
    route: "/barcode-manager",
    role: "Admin",
    api: (api) => api.get("/api/pending-barcodes", [barcode(9, false, false, 99)]),
  });
  await screen.findByText("Something went wrong");
  expect(screen.getByTestId("button-print")).toBeDisabled();
  expect(screen.queryByText("CODE-9")).toBeNull();
  expect(screen.queryByTestId("checkbox-select-all")).toBeNull();
});

it("filters archived groups without exposing cost facets under a restricted grant", async () => {
  const page = renderPage(<OrphanedRecords />, {
    route: "/orphaned-records",
    role: "Admin",
    api: (api) =>
      api
        .get("/api/orphaned-records", { orphanedVouchers: [], unbalancedVouchers: [] })
        .get("/api/stock-group-archives", [archive(1, "Group A", "5"), archive(2, "Group B", "12")])
        .get("/api/my-erp-pages", { fullAccess: true, pageKeys: [], hiddenErpCostFields: ["stock_rates"] }),
  });
  await choose(page, "archived-stock-group-desktop-group", "Stock Group", "Group B");
  expect(screen.queryByTestId("row-archive-1")).toBeNull();
  expect(screen.getByTestId("row-archive-2")).toBeInTheDocument();
  expect(screen.queryByTestId("archived-stock-group-desktop-value")).toBeNull();
  expect(screen.queryByTestId("text-archive-value-2")).toBeNull();
  expect(screen.queryByText("$ 123.45")).toBeNull();
  expect(screen.getByTestId("button-restore-archive-2")).toBeEnabled();
  expect(page.writes()).toEqual([]);
});

it("rejects archived rows from a different company and offers no restore action", async () => {
  renderPage(<OrphanedRecords />, {
    route: "/orphaned-records",
    role: "Admin",
    api: (api) =>
      api
        .get("/api/orphaned-records", { orphanedVouchers: [], unbalancedVouchers: [] })
        .get("/api/stock-group-archives", [{ ...archive(3, "Other tenant", "5"), companyId: 99 }]),
  });
  await screen.findByText("Something went wrong");
  expect(screen.queryByText("Other tenant")).toBeNull();
  expect(screen.queryByTestId("button-restore-archive-3")).toBeNull();
});

it("qualifies every pending and used barcode field, with selection reset and zero-match recovery", async () => {
  const rows = [
    barcode(1, false),
    { ...barcode(2, true), createdAt: "2026-11-02T12:00:00Z" },
    barcode(11, true, true),
    { ...barcode(12, true, true), createdAt: "2026-11-03T12:00:00Z" },
  ];
  const page = renderPage(<BarcodeManager />, {
    route: "/barcode-manager",
    role: "Admin",
    api: (api) => api.get("/api/pending-barcodes", rows),
  });
  await screen.findByTestId("barcode-pending-desktop-barcode");
  // Keep clear operations scoped to the specific card using its header menu.
  function clearFor(prefix: string) {
    const control = screen.getByTestId(prefix + "-desktop-barcode");
    let parent: HTMLElement | null = control.parentElement;
    while (parent && !within(parent).queryByRole("button", { name: "Clear all column filters" }))
      parent = parent.parentElement;
    if (!parent) throw Error("Missing barcode clear control");
    return within(parent).getByRole("button", { name: "Clear all column filters" });
  }
  for (const [field, label, value] of [
    ["barcode", "Barcode", "CODE-1"],
    ["status", "Status", "Not Printed"],
    ["created", "Created", "2026-11-01"],
  ]) {
    await choose(page, "barcode-pending-desktop-" + field, label, value);
    expect(screen.getByTestId("row-barcode-1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-barcode-2")).toBeNull();
    await page.user.click(clearFor("barcode-pending"));
    expect(screen.getByTestId("row-barcode-2")).toBeInTheDocument();
  }
  for (const [field, label, value] of [
    ["barcode", "Barcode", "CODE-11"],
    ["created", "Created", "2026-11-01"],
  ]) {
    await choose(page, "barcode-used-desktop-" + field, label, value);
    expect(screen.queryByText("CODE-12")).toBeNull();
    expect(screen.getByText("CODE-11")).toBeInTheDocument();
    await page.user.click(clearFor("barcode-used"));
    expect(screen.getByText("CODE-12")).toBeInTheDocument();
  }
  await page.user.click(screen.getByTestId("barcode-used-desktop-status"));
  const menu = await screen.findByRole("dialog", { name: "Status column filter" });
  expect(within(menu).getByRole("checkbox", { name: "In Inventory" })).toBeInTheDocument();
  await page.user.click(within(menu).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
  expect(screen.getByText("No used barcodes match.")).toBeInTheDocument();
  await page.user.click(clearFor("barcode-used"));
  expect(screen.getByText("CODE-12")).toBeInTheDocument();
  expect(page.writes()).toEqual([]);
});

it("qualifies all six archive fields with resolved cost grant and preserves individual actions", async () => {
  const a = { ...archive(1, "Group A", "5"), locationName: "North", totalValue: "25", itemCount: 1 };
  const b = {
    ...archive(2, "Group B", "12"),
    locationName: "South",
    totalValue: "120",
    itemCount: 2,
    archivedAt: "2026-11-02T12:00:00Z",
  };
  const page = renderPage(<OrphanedRecords />, {
    route: "/orphaned-records",
    role: "Admin",
    api: (api) =>
      api
        .get("/api/orphaned-records", { orphanedVouchers: [], unbalancedVouchers: [] })
        .get("/api/stock-group-archives", [a, b])
        .get("/api/my-erp-pages", { fullAccess: true, pageKeys: [], hiddenErpCostFields: [] }),
  });
  await screen.findByTestId("archived-stock-group-desktop-value");
  for (const [field, label, value] of [
    ["group", "Stock Group", "Group B"],
    ["location", "Location", "South"],
    ["items", "Items", "2"],
    ["qty", "Total Qty", "12"],
    ["value", "Total Value", "120"],
    ["date", "Archived Date", "2026-11-02"],
  ]) {
    await choose(page, "archived-stock-group-desktop-" + field, label, value);
    expect(screen.queryByTestId("row-archive-1")).toBeNull();
    expect(screen.getByTestId("row-archive-2")).toBeInTheDocument();
    expect(screen.getByTestId("button-restore-archive-2")).toBeEnabled();
    await page.user.click(screen.getByRole("button", { name: "Clear all column filters" }));
    expect(screen.getByTestId("row-archive-1")).toBeInTheDocument();
  }
  expect(page.writes()).toEqual([]);
});
