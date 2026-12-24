/** Production / Consumption: saved vouchers with unusual contents, refused updates, and moving between item cells. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond, type RenderPageOptions } from "../pageHarness";
import { COTTON, DENIM, WAREHOUSE, chooseLocation, openAdjustmentForm, save } from "./stockAdjustmentPage";

const VOUCHER = { id: 55, voucherDate: "2026-11-20", optional: true };
function openEdit(adjustment: object, api?: RenderPageOptions["api"]) {
  return openAdjustmentForm({
    voucherIdToEdit: VOUCHER.id,
    api: (a) => {
      a.get("/api/vouchers/:id", VOUCHER);
      a.get("/api/stock-adjustments", [{ id: 9, locationId: WAREHOUSE.id, notes: null, ...adjustment }]);
      a.patch("/api/vouchers/:id", { id: VOUCHER.id });
      a.put("/api/stock-adjustments/:id", { id: 9 });
      api?.(a);
    },
  });
}
const item = (row: number) => screen.getByTestId(`input-adjustment-item-${row}`);

describe("a saved stock adjustment", () => {
  it("without lines opens with one empty line at its location", async () => {
    openEdit({ items: [] });
    await waitFor(() => expect(screen.getByTestId("input-adjustment-date")).toHaveValue("2026-11-20"));
    expect(screen.getByRole("combobox", { name: "Location" })).toHaveTextContent(WAREHOUSE.name);
    expect(item(0)).toHaveValue("");
    expect(screen.queryByTestId("input-adjustment-item-1")).toBeNull();
    expect(screen.getByTestId("input-adjustment-notes")).toHaveValue("");
  });

  it("keeps an item that no longer exists as an unnamed line", async () => {
    openEdit({
      items: [
        { stockItemId: 999, quantity: "3", rate: null },
        { stockItemId: DENIM.id, quantity: "2", rate: "30" },
      ],
    });
    await waitFor(() => expect(item(1)).toHaveValue(DENIM.name));
    expect(item(0)).toHaveValue("");
    expect(screen.getByTestId("input-adjustment-qty-0")).toHaveValue(3);
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 60");
  });

  it("stays open with the reason when the update is refused, and leaves the stock alone", async () => {
    const page = openEdit({ items: [{ stockItemId: COTTON.id, quantity: "-4", rate: "12.5" }] }, (a) =>
      a.patch("/api/vouchers/:id", respond(409, { message: "Period is closed" }))
    );
    await waitFor(() => expect(item(0)).toHaveValue(COTTON.name));
    await save(page);
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/vouchers/55")[0]).toMatchObject({
      description: "Stock consumption at Warehouse",
      totalAmount: "50",
      optional: true,
    });
    expect(page.sent("PUT", "/api/stock-adjustments/9")).toEqual([]);
    expect(item(0)).toHaveValue(COTTON.name);
  });
});

describe("the item cell", () => {
  it("walks the matches with the arrow keys and picks one with Enter", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, WAREHOUSE.name);
    await page.user.click(item(0));
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    await waitFor(() => expect(item(0)).toHaveValue(DENIM.name));
    expect(screen.getByTestId("input-adjustment-rate-0")).toHaveValue(30);
  });
});
