/**
 * Editing an existing Production / Consumption voucher, and exporting the
 * lines on screen to Excel.
 */
import type ExcelJS from "exceljs";
import { screen, waitFor } from "@testing-library/react";
import { utils } from "@/lib/excelHelper";
import { StockAdjustmentForm } from "@/pages/vouchers/StockAdjustmentForm";
import { ReadOnlyRoleRouteGate } from "@/components/ReadOnlyRoleRouteGate";
import { renderPage } from "../pageHarness";
import {
  COTTON,
  DENIM,
  WAREHOUSE,
  chooseLocation,
  openAdjustmentForm,
  pickItem,
  save,
  setQuantity,
  setType,
} from "./stockAdjustmentPage";

const exported = vi.hoisted(() => ({ calls: [] as Array<{ workbook: ExcelJS.Workbook; fileName: string }> }));
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile: vi.fn(async (workbook: ExcelJS.Workbook, fileName: string) => {
    exported.calls.push({ workbook, fileName });
  }),
}));

beforeEach(() => {
  exported.calls = [];
});

const VOUCHER = { id: 55, voucherDate: "2026-11-20", optional: false };
const ADJUSTMENT = {
  id: 9,
  locationId: WAREHOUSE.id,
  adjustmentType: "Mixed",
  notes: "Old note",
  items: [
    { stockItemId: COTTON.id, quantity: "-4", rate: "12.5" },
    { stockItemId: DENIM.id, quantity: "2", rate: "30" },
  ],
};

function openEdit() {
  return openAdjustmentForm({
    voucherIdToEdit: VOUCHER.id,
    api: (api) => {
      api.get("/api/vouchers/:id", VOUCHER);
      api.get("/api/stock-adjustments", [ADJUSTMENT]);
      api.patch("/api/vouchers/:id", { id: VOUCHER.id });
      api.put("/api/stock-adjustments/:id", { id: ADJUSTMENT.id });
    },
  });
}

function sheetRows(index = 0): Record<string, unknown>[] {
  const sheet = exported.calls[index].workbook.worksheets[0];
  return utils.sheet_to_json<Record<string, unknown>>(sheet);
}

describe("Stock adjustment edit", () => {
  it("loads the saved lines with consumption shown as positive Consume quantities", async () => {
    openEdit();
    await waitFor(() => expect(screen.getByTestId("input-adjustment-item-0")).toHaveValue("Cotton Bale"));
    expect(screen.getByTestId("input-adjustment-type-0")).toHaveValue("Consume");
    expect(screen.getByTestId("input-adjustment-qty-0")).toHaveValue(4);
    expect(screen.getByTestId("input-adjustment-type-1")).toHaveValue("Produce");
    expect(screen.getByTestId("input-adjustment-item-1")).toHaveValue("Denim Roll");
    expect(screen.getByTestId("input-adjustment-date")).toHaveValue("2026-11-20");
    expect(screen.getByTestId("input-adjustment-notes")).toHaveValue("Old note");
    // Produce 2 × 30 = 60 less consume 4 × 12.50 = 50.
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 10");
  });

  it("updates the voucher and its adjustment, then returns to the day book", async () => {
    const page = openEdit();
    await waitFor(() => expect(screen.getByTestId("input-adjustment-qty-0")).toHaveValue(4));
    await setQuantity(page, 0, "5");
    await save(page);

    await waitFor(() => expect(page.sent("PUT", "/api/stock-adjustments/9")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/55")).toEqual([
      { voucherDate: "2026-11-20", description: "Stock mixed at Warehouse", totalAmount: "-2.5", optional: false },
    ]);
    expect(page.sent("PUT", "/api/stock-adjustments/9")).toEqual([
      {
        locationId: WAREHOUSE.id,
        adjustmentType: "Mixed",
        notes: "Old note",
        items: [
          { stockItemId: COTTON.id, quantity: "-5", rate: "12.5" },
          { stockItemId: DENIM.id, quantity: "2", rate: "30" },
        ],
      },
    ]);
    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(await screen.findByText("Production/Consumption voucher updated successfully")).toBeInTheDocument();
  });
});

describe("Stock adjustment export", () => {
  it("keeps Export disabled until a line has an item and quantity", async () => {
    openAdjustmentForm();
    expect(await screen.findByTestId("button-export-production-consumption")).toBeDisabled();
  });

  it("exports a summary of consumption and production totals", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await page.user.click(screen.getByTestId("button-export-production-consumption"));
    await page.user.click(await screen.findByTestId("export-prod-cons-summary"));

    await waitFor(() => expect(exported.calls).toHaveLength(1));
    expect(exported.calls[0].fileName).toMatch(/production.consumption.summary.*\.xlsx$/i);
    expect(sheetRows()).toEqual([
      expect.objectContaining({
        "Voucher Type": "Production/Consumption",
        Location: "Warehouse",
        "Consumption Total": "50.00",
        "Production Total": "0.00",
        "Number of Items": 1,
        Optional: "No",
      }),
    ]);
    expect(await screen.findByText("Export successful")).toBeInTheDocument();
  });

  it("exports one detailed row per line", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await setType(page, 0, "p");
    await pickItem(page, 0, "den");
    await setQuantity(page, 0, "1.5");
    await page.user.click(screen.getByTestId("button-export-production-consumption"));
    await page.user.click(await screen.findByTestId("export-prod-cons-detailed"));

    await waitFor(() => expect(exported.calls).toHaveLength(1));
    expect(sheetRows()).toEqual([
      expect.objectContaining({
        "Entry Type": "Production",
        Location: "Warehouse",
        "Item Code": "DEN",
        "Item Name": "Denim Roll",
        Quantity: "1.50",
        Rate: "30.00",
        Amount: "45.00",
      }),
    ]);
    expect(page.writes()).toEqual([]);
  });
});

describe("Stock adjustment for read-only roles", () => {
  it("does not open the voucher form for a Create Only user", () => {
    const page = renderPage(
      <ReadOnlyRoleRouteGate role="Create Only">
        <StockAdjustmentForm voucherIdToEdit={null} isPOS={false} />
      </ReadOnlyRoleRouteGate>,
      { route: "/vouchers?tab=adjustment", role: "Create Only" }
    );
    expect(screen.getByTestId("read-only-role-route-notice")).toHaveTextContent("not available to Create Only users");
    expect(screen.queryByTestId("button-save-adjustment-voucher")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("sends a View Only user's voucher edit link to the read-only voucher view", async () => {
    const page = renderPage(
      <ReadOnlyRoleRouteGate role="View Only">
        <StockAdjustmentForm voucherIdToEdit={VOUCHER.id} isPOS={false} />
      </ReadOnlyRoleRouteGate>,
      { route: `/vouchers/${VOUCHER.id}/edit`, role: "View Only" }
    );
    await waitFor(() => expect(page.path()).toBe(`/voucher-detail/${VOUCHER.id}`));
    expect(page.writes()).toEqual([]);
  });
});
