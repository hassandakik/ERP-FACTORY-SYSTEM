/**
 * Factory raw stock: the source table filters Category, Source / Supplier and
 * the kg columns before its category grouping, and the mix batch list filters
 * Batch Code, Name, Date and Total (kg) before its 15-batch preview. KPI cards
 * and the Combined Total keep every row; cost columns are never pickers.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { SupplierMixBatchHistoryDialog } from "@/pages/factory/production-raw-stock/SupplierMixBatchHistoryDialog";
import { openRawStock } from "./rawStockFixtures";

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(await screen.findByTestId(testId));
  const filter = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: value }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));
}

it("filters raw stock sources by category before grouping", async () => {
  const page = openRawStock();
  expect((await screen.findAllByText("Local Sweep")).length).toBeGreaterThan(0);
  await keepOnly(page, "factory-raw-stock-desktop-category", "Category column filter", "Uncategorized");
  expect(screen.getAllByText("Local Sweep").length).toBeGreaterThan(0);
  expect(screen.getByTestId("factory-raw-stock-filtered")).toHaveTextContent(/1.*3/);
  expect(within(screen.getByTestId("factory-raw-stock-filters")).queryByText(/Value/)).toBeNull();
});

it("filters mix batches by name and keeps the combined total of every batch", async () => {
  const page = openRawStock();
  await screen.findByTestId("row-mix-batch-22");
  const combined = screen.getByText("Combined Total").closest("tr")?.textContent;
  await keepOnly(page, "factory-mix-batches-desktop-name", "Name column filter", "Morning blend");
  expect(screen.queryByTestId("row-mix-batch-22")).toBeNull();
  expect(screen.getByTestId("row-mix-batch-21")).toBeInTheDocument();
  expect(screen.getByText("Combined Total").closest("tr")?.textContent).toBe(combined);
  expect(within(screen.getByTestId("factory-mix-batches-filters")).queryByText(/Cost/)).toBeNull();
});

it("filters a supplier's raw material history by type and keeps the In/Out totals", async () => {
  const page = renderPage(
    <SupplierMixBatchHistoryDialog supplierId={4} supplierName="Atlas Rags" open onClose={() => undefined} />,
    {
      appMode: "factory",
      route: "/factory/raw-stock",
      axe: FACTORY_AXE,
      api: (api) =>
        api.get("/api/factory/raw-stock/history/4", [
          {
            kind: "receipt",
            type: "RECEIPT",
            date: "2026-05-01",
            createdAt: "2026-05-01",
            kg: 1000,
            costPerKg: 1.2,
            currencyCode: "USD",
            label: "Container",
            ref: "MSCU1",
            rawStockId: 1,
          },
          {
            kind: "batch",
            type: "USED",
            date: "2026-05-03",
            createdAt: "2026-05-03",
            kg: 300,
            costPerKg: 1.2,
            currencyCode: "USD",
            label: "Batch",
            ref: "MB-1",
            batchId: 7,
            batchStatus: "Mix Batch",
          },
        ]),
    }
  );
  await screen.findByText("MB-1");
  const totals = screen.getByText(/In \(received\/added\)/).textContent;
  await keepOnly(page, "factory-raw-stock-history-desktop-type", "Type column filter", "Offload / Receipt");
  expect(screen.queryByText("MB-1")).toBeNull();
  expect(screen.getByText("MSCU1")).toBeInTheDocument();
  expect(screen.getByText(/In \(received\/added\)/).textContent).toBe(totals);
});
