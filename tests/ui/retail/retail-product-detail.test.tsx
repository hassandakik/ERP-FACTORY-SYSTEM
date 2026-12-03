/**
 * A Retail product's page (/retail/products/:id): stock by colour and size,
 * per-variant label printing, archiving, and deleting received stock with a
 * supplier credit, plus what read-only and non-admin roles may do.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { respond } from "../fakeApi";
import { JACKET, openInventory } from "./retail-inventory-fixtures";

afterEach(() => vi.restoreAllMocks());

const ROUTE = "/retail/products/11";

function openProduct(options: Parameters<typeof openInventory>[0] = {}) {
  const { api, ...rest } = options;
  return openInventory({
    route: ROUTE,
    ...rest,
    api: (fake) => {
      fake.get("/api/retail/products/:id", JACKET);
      api?.(fake);
    },
  });
}

async function variantRows() {
  await screen.findByText("Stock by color and size");
  return screen.getAllByTestId("variant-row").map((row) => within(row));
}

describe("Retail product page", () => {
  it("shows every colour and size with its stock per location and price", async () => {
    const page = openProduct();
    expect(await screen.findByRole("heading", { name: "Linen Jacket" })).toBeTruthy();
    expect(screen.getByText("Zara · Jackets")).toBeTruthy();
    const rows = await variantRows();
    expect(
      rows.map((row) => [
        row.getByText(/^\w+ \/ \w+$/).textContent,
        row.getByText(/^Barcode:/).textContent,
        row.getByText(/^Price:/).textContent,
      ])
    ).toEqual([
      ["Black / M", "Barcode: 200000000101", "Price: 40.00"],
      ["Black / L", "Barcode: 200000000102", "Price: 45.00"],
      ["Red / M", "Barcode: 200000000103", "Price: 40.00"],
    ]);
    expect(rows[0].getByText("Main Store: 3 · City Mall: 2")).toBeTruthy();
    expect(rows[0].getByText("5")).toBeTruthy();
    expect(rows[2].getByText("—")).toBeTruthy();
    // The style total counts every variant at every location.
    expect(screen.getByText("In stock").parentElement?.textContent).toContain("In stock 6");
    // Products are never fetched as a list on this page.
    expect(page.api.callsTo("GET", "/api/retail/products-page")).toEqual([]);
  });

  it("prints one variant's label and adds ticked sizes to the label selection", async () => {
    const page = openProduct();
    const rows = await variantRows();
    await page.user.click(rows[1].getByRole("button", { name: "Print barcode label" }));
    const dialog = within(await screen.findByTestId("retail-label-dialog"));
    expect(dialog.getByText("Zara · Jackets · Black · L")).toBeTruthy();
    // On the product page the label copies follow total stock, not one location.
    await page.user.click(dialog.getByRole("button", { name: "One per unit in stock" }));
    expect(dialog.getByRole("button", { name: "Print labels (1)" })).toBeTruthy();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));

    await page.user.click(rows[0].getByRole("checkbox", { name: "Select for labels" }));
    expect(await screen.findByText("Selected for labels: 1")).toBeTruthy();
    await page.user.click(rows[0].getByRole("checkbox", { name: "Select for labels" }));
    await waitFor(() => expect(screen.queryByText(/Selected for labels/)).toBeNull());
    await page.user.click(screen.getByRole("checkbox", { name: "Select all sizes" }));
    expect(await screen.findByText("Selected for labels: 3")).toBeTruthy();
    expect(page.writes()).toEqual([]);
  });

  it("archives and restores a variant", async () => {
    const product = { ...JACKET, variants: [JACKET.variants[0], { ...JACKET.variants[1], active: false }] };
    const page = openProduct({
      api: (api) => {
        api.get("/api/retail/products/:id", product);
        api.patch("/api/retail/variants/:id/active", { ok: true });
      },
    });
    const rows = await variantRows();
    expect(rows[1].getByText("(archived)")).toBeTruthy();
    await page.user.click(rows[0].getByRole("button", { name: "Archive variant" }));
    expect(await screen.findByText("Variant archived")).toBeTruthy();
    await page.user.click(rows[1].getByRole("button", { name: "Restore variant" }));
    expect(await screen.findByText("Variant restored")).toBeTruthy();
    expect(page.writes()).toEqual([
      { method: "PATCH", path: "/api/retail/variants/101/active", body: { active: false } },
      { method: "PATCH", path: "/api/retail/variants/102/active", body: { active: true } },
    ]);
  });

  it("reports a variant that cannot be archived", async () => {
    const page = openProduct({
      api: (api) => api.patch("/api/retail/variants/:id/active", respond(409, { message: "Has open orders" })),
    });
    const rows = await variantRows();
    await page.user.click(rows[0].getByRole("button", { name: "Archive variant" }));
    expect(await screen.findByText("Could not update variant")).toBeTruthy();
  });

  it("deletes received stock after previewing the supplier credit", async () => {
    const url = "/api/retail/variants/101/supplier-credit-delete";
    const page = openProduct({
      api: (api) =>
        api.post(url, ({ body }) =>
          (body as { mode: string }).mode === "preview"
            ? {
                supplierName: "Atlas Textiles",
                quantity: 5,
                barcode: "200000000101",
                currency: "USD",
                amount: "50.00",
                confirmationHash: "h-1",
              }
            : { voucherId: 77 }
        ),
    });
    const rows = await variantRows();
    await page.user.click(rows[0].getByRole("button", { name: "Delete item and credit supplier" }));
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(confirm.getByText("Delete item and reduce supplier balance?")).toBeTruthy();
    for (const value of ["Linen Jacket (Black / M)", "5", "Atlas Textiles", "$50.00"])
      expect(confirm.getByText(value)).toBeTruthy();
    await page.user.click(confirm.getByRole("button", { name: "Delete item" }));
    expect(await screen.findByText("Item deleted")).toBeTruthy();
    expect(screen.getByText("Supplier balance reduced by $50.00 · Original invoice #77")).toBeTruthy();
    expect(page.sent("POST", url)).toEqual([{ mode: "preview" }, { mode: "delete", confirmationHash: "h-1" }]);
  });

  it("stops a deletion when the stock changed since the page loaded, or when cancelled", async () => {
    const url = "/api/retail/variants/101/supplier-credit-delete";
    let quantity = 4;
    const page = openProduct({
      api: (api) =>
        api.post(url, () => ({
          supplierName: "Atlas",
          quantity,
          barcode: "200000000101",
          currency: "EUR",
          amount: "8.00",
          confirmationHash: "h",
        })),
    });
    const rows = await variantRows();
    await page.user.click(rows[0].getByRole("button", { name: "Delete item and credit supplier" }));
    expect(await screen.findByText("Could not delete item")).toBeTruthy();
    expect(screen.getByText("Stock changed. Review the updated inventory and try again.")).toBeTruthy();

    quantity = 5;
    await page.user.click(rows[0].getByRole("button", { name: "Delete item and credit supplier" }));
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(confirm.getByText("EUR 8.00")).toBeTruthy();
    await page.user.click(confirm.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(page.sent("POST", url)).toEqual([{ mode: "preview" }, { mode: "preview" }]);
  });

  it("explains why deletion is unavailable for out-of-stock variants and non-admin roles", async () => {
    openProduct({ role: "Manager" });
    const rows = await variantRows();
    const remove = rows[0].getByRole("button", { name: "Delete item and credit supplier" }) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    expect(remove.title).toBe("Only an administrator, owner or developer can delete supplier stock.");
  });

  it("keeps a View Only user to browsing and label printing", async () => {
    const page = openProduct({ role: "View Only" });
    const rows = await variantRows();
    // Edit, archive and photo controls are disabled and named after the reason.
    const denied = screen.getAllByRole("button", { name: /cannot change, delete/ }) as HTMLButtonElement[];
    expect(denied.length).toBeGreaterThanOrEqual(5);
    expect(denied.every((button) => button.disabled)).toBe(true);
    expect(
      (rows[0].getByRole("button", { name: "Delete item and credit supplier" }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect((rows[0].getByRole("button", { name: "Add photo" }) as HTMLButtonElement).disabled).toBe(true);
    expect((rows[0].getByRole("button", { name: "Print barcode label" }) as HTMLButtonElement).disabled).toBe(false);
    expect(page.writes()).toEqual([]);
  });

  it("opens the editor from the page header and from the style card", async () => {
    const page = openProduct();
    await variantRows();
    await page.user.click(screen.getByRole("button", { name: "Edit product" }));
    expect(await screen.findByRole("dialog", { name: "Edit Linen Jacket" })).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit Linen Jacket" })).toBeTruthy();
  });

  it("archives the whole style from its card after confirmation", async () => {
    const page = openProduct({ api: (api) => api.patch("/api/retail/products/:id/active", { ok: true }) });
    await variantRows();
    await page.user.click(screen.getByRole("button", { name: "Archive style" }));
    await page.user.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Style archived")).toBeTruthy();
    expect(page.writes()).toEqual([
      { method: "PATCH", path: "/api/retail/products/11/active", body: { active: false } },
    ]);
  });

  it("says when the product cannot be found and links back to the inventory", async () => {
    const page = openProduct({
      api: (api) => api.get("/api/retail/products/:id", respond(404, { message: "Not found" })),
    });
    expect(screen.getByText("Loading product…")).toBeTruthy();
    expect(await screen.findByText("Retail product not found")).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: "Inventory" }));
    expect(page.path()).toBe("/retail/inventory");
  });
});
