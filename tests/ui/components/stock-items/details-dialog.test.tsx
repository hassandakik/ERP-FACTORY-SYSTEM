/** The stock item dialog: item details, location prices, code aliases and voucher history. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StockItemDetailsDialog } from "@/components/StockItemDetailsDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";

const item = {
  id: 7,
  code: "A1",
  name: "Shirts",
  barcode: null,
  uom: "KG",
  stockGroupId: 1,
  gradeId: null,
  categoryId: null,
  sellingPrice: "10",
  active: true,
};
const PRICES = "/api/stock-items/7/location-prices";
const ALIASES = "/api/stock-items/7/code-aliases";

function renderDetails(options: RenderPageOptions = {}) {
  return renderPage(
    <StockItemDetailsDialog open onOpenChange={() => undefined} stockItemId={7} stockItemName="Shirts" />,
    {
      confirmHost: true,
      ...options,
      api: (api) => {
        api.get("/api/stock-items/7", item);
        api.get("/api/stock-groups", [
          { id: 1, code: "G1", name: "Tops" },
          { id: 2, code: "G2", name: "Bottoms" },
        ]);
        api.get("/api/stock-categories", [{ id: 3, name: "Summer", active: false }]);
        api.get("/api/locations", [{ id: 5, name: "Warehouse" }]);
        api.get(PRICES, [{ id: 50, locationId: 5, locationName: "Warehouse", sellingPrice: "12" }]);
        api.get(ALIASES, [{ id: 60, stockItemId: 7, companyId: 1, aliasCode: "SH", description: "Old code" }]);
        options.api?.(api);
      },
    }
  );
}
type Page = ReturnType<typeof renderDetails>;
const openTab = (page: Page, name: string) => page.user.click(screen.getByRole("tab", { name }));

describe("Item details", () => {
  it("saves only the fields that changed", async () => {
    const page = renderDetails({ api: (api) => api.patch("/api/stock-items/7", { ok: true }) });
    expect(await screen.findByTestId("text-stock-group")).toHaveTextContent("Tops");
    await page.user.click(screen.getByTestId("button-edit-details"));
    await retype(page, screen.getByLabelText("Name"), " ");
    await page.user.click(screen.getByTestId("button-save-details"));
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await retype(page, screen.getByLabelText("Name"), "Shirts B");
    await retype(page, screen.getByLabelText("Code"), "A2");
    await pick(page, "Stock Group", "Bottoms");
    await pick(page, "Category", "Summer (inactive)");
    await page.user.click(screen.getByTestId("button-save-details"));
    expect(await screen.findByText("Stock Item Updated")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/stock-items/7")).toEqual([
      { code: "A2", name: "Shirts B", stockGroupId: 2, categoryId: 3 },
    ]);
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("keeps the edit open when the server refuses, and discards it on cancel", async () => {
    const page = renderDetails({
      api: (api) => api.patch("/api/stock-items/7", respond(409, { message: "Code already used" })),
    });
    await screen.findByTestId("text-uom");
    await page.user.click(screen.getByTestId("button-edit-details"));
    await retype(page, screen.getByLabelText("Unit of Measure"), "PCS");
    await page.user.click(screen.getByTestId("button-save-details"));
    expect(await screen.findByText("Code already used")).toBeInTheDocument();
    expect(screen.getByLabelText("Unit of Measure")).toHaveValue("PCS");
    await page.user.click(screen.getByTestId("button-cancel-details"));
    expect(screen.getByTestId("text-uom")).toHaveTextContent("KG");
  });
});

describe("Location prices", () => {
  it("adds and edits a price, asking for what is missing", async () => {
    const page = renderDetails({ api: (api) => api.post(PRICES, { ok: true }) });
    await openTab(page, "Location Prices");
    await page.user.click(screen.getByTestId("button-add-location-price"));
    expect(await screen.findByText("Please fill in all fields")).toBeInTheDocument();
    await pick(page, "Location", "Warehouse");
    await page.user.type(screen.getByLabelText("Selling Price *"), "15.5");
    await page.user.click(screen.getByTestId("button-add-location-price"));
    expect(await screen.findByText("Location price saved successfully")).toBeInTheDocument();

    await page.user.click(await screen.findByTestId("button-edit-location-price-50"));
    const field = screen.getByTestId("input-edit-location-price");
    expect(field).toHaveValue("12");
    await page.user.clear(field);
    await page.user.click(screen.getByTestId("button-save-location-price"));
    expect(await screen.findByText("Please enter a price")).toBeInTheDocument();
    await page.user.type(field, "13");
    await page.user.click(screen.getByTestId("button-save-location-price"));
    await waitFor(() => expect(screen.queryByTestId("input-edit-location-price")).not.toBeInTheDocument());
    expect(page.sent("POST", PRICES)).toEqual([
      { locationId: 5, sellingPrice: "15.5" },
      { locationId: 5, sellingPrice: "13" },
    ]);
    await page.user.click(screen.getByTestId("button-edit-location-price-50"));
    await page.user.click(screen.getByTestId("button-cancel-location-price"));
    expect(page.sent("POST", PRICES)).toHaveLength(2);
  });

  it("deletes a price only once confirmed, and shows refusals", async () => {
    const page = renderDetails({
      api: (api) => {
        api.delete("/api/stock-item-location-prices/50", respond(409, { message: "Price is in use" }));
        api.post(PRICES, respond(409, { message: "Price list is locked" }));
      },
    });
    await openTab(page, "Location Prices");
    const answer = async (name: string) => {
      await page.user.click(await screen.findByTestId("button-delete-location-price-50"));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));
    };
    await answer("Cancel");
    expect(page.writes()).toEqual([]);
    await answer("Delete");
    expect(await screen.findByText("Price is in use")).toBeInTheDocument();
    page.api.delete("/api/stock-item-location-prices/50", { ok: true });
    await answer("Delete");
    expect(await screen.findByText("Location price deleted successfully")).toBeInTheDocument();
    await pick(page, "Location", "Warehouse");
    await page.user.type(screen.getByLabelText("Selling Price *"), "1");
    await page.user.click(screen.getByTestId("button-add-location-price"));
    expect(await screen.findByText("Price list is locked")).toBeInTheDocument();
  });

  it("says when there are none", async () => {
    const page = renderDetails({ api: (api) => api.get(PRICES, []) });
    await openTab(page, "Location Prices");
    expect(await screen.findByText("No location prices added yet")).toBeInTheDocument();
  });
});

describe("Code aliases", () => {
  it("adds an alias and deletes one after a confirmation", async () => {
    const page = renderDetails({
      api: (api) => {
        api.post(ALIASES, { ok: true });
        api.delete("/api/stock-item-code-aliases/60", { ok: true });
      },
    });
    await openTab(page, "Code Aliases");
    await page.user.click(screen.getByTestId("button-add-alias"));
    expect(await screen.findByText("Alias code is required")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Alias Code *"), " SH2 ");
    await page.user.click(screen.getByTestId("button-add-alias"));
    expect(await screen.findByText("Code alias created successfully")).toBeInTheDocument();
    expect(page.sent("POST", ALIASES)).toEqual([{ aliasCode: "SH2" }]);
    const answer = async (name: string) => {
      await page.user.click(await screen.findByTestId("button-delete-alias-60"));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));
    };
    await answer("Cancel");
    expect(page.sent("DELETE", /code-aliases/)).toHaveLength(0);
    await answer("Delete");
    expect(await screen.findByText("Code alias deleted successfully")).toBeInTheDocument();
  });

  it("shows why an alias could not be added or deleted", async () => {
    const page = renderDetails({
      api: (api) => {
        api.post(ALIASES, respond(409, { message: "Alias already used" }));
        api.delete("/api/stock-item-code-aliases/60", respond(409, { message: "Alias is needed" }));
      },
    });
    await openTab(page, "Code Aliases");
    await page.user.type(screen.getByLabelText("Alias Code *"), "SH");
    await page.user.type(screen.getByLabelText("Description"), "Dup");
    await page.user.click(screen.getByTestId("button-add-alias"));
    expect(await screen.findByText("Alias already used")).toBeInTheDocument();
    expect(page.sent("POST", ALIASES)).toEqual([{ aliasCode: "SH", description: "Dup" }]);
    await page.user.click(await screen.findByTestId("button-delete-alias-60"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Alias is needed")).toBeInTheDocument();
  });
});

describe("Voucher history", () => {
  // Rows as GET /api/stock-items/:id/voucher-history returns them (server/storage/stock-ops/item-history.ts).
  const row = (voucherId: number, voucherType: string, quantityIn: string, quantityOut: string) => ({
    voucherId,
    voucherNumber: `V-${voucherId}`,
    voucherType,
    voucherDate: "2026-06-01",
    locationId: 5,
    locationName: "Warehouse",
    locationCode: "W",
    quantityIn,
    quantityOut,
    rate: "2.5",
    amount: "10",
  });

  it("shows what each voucher moved and opens it", async () => {
    const page = renderDetails({
      api: (api) =>
        api.get("/api/stock-items/7/voucher-history", [
          row(90, "Sales", "0", "4"),
          row(91, "Stock Transfer", "6", "0"),
        ]),
    });
    await openTab(page, "Voucher History");
    expect(await screen.findByText("Qty: -4 @ 2.5")).toBeInTheDocument();
    expect(screen.getByText("Qty: 6 @ 2.5")).toBeInTheDocument();
    expect(screen.getByText("Stock Transfer")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-view-voucher-91"));
    expect(page.path()).toBe("/voucher-detail/91");
  });

  it("says when nothing has moved", async () => {
    const page = renderDetails();
    await openTab(page, "Voucher History");
    expect(await screen.findByText("No transactions found")).toBeInTheDocument();
  });
});
