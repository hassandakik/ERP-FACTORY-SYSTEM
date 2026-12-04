/**
 * Retail inventory record actions: inline selling-price edits, archiving and
 * restoring a style, opening the editor, and what read-only roles can do.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../fakeApi";
import { findCard, JACKET, openInventory, TEE } from "./retail-inventory-fixtures";

const BLACK_M_PRICE = "Selling price for Zara · Jackets · Black · M · 200000000101";
const BLACK_L_PRICE = "Selling price for Zara · Jackets · Black · L · 200000000102";

describe("Retail inventory actions", () => {
  it("saves an inline selling price with the price it replaces, then moves to the next price", async () => {
    const page = openInventory({ api: (api) => api.patch("/api/retail/products/:id", { ok: true }) });
    const jacket = await findCard("Linen Jacket");
    const price = jacket.getByRole("textbox", { name: BLACK_M_PRICE }) as HTMLInputElement;
    expect(price.value).toBe("40");
    await page.user.clear(price);
    await page.user.type(price, "42.5{Enter}");
    await waitFor(() =>
      expect(page.writes()).toEqual([
        {
          method: "PATCH",
          path: "/api/retail/products/11",
          body: { updateSellingPrice: { variantId: 101, sellingPrice: 42.5, expectedSellingPrice: 40 } },
        },
      ])
    );
    expect(await screen.findByText("Selling price saved")).toBeTruthy();
    expect(document.activeElement).toBe(jacket.getByRole("textbox", { name: BLACK_L_PRICE }));
    // Enter on an unchanged price only moves on.
    await page.user.keyboard("{Enter}");
    expect(page.writes()).toHaveLength(1);
  });

  it("rejects an invalid selling price without sending anything, and Escape restores it", async () => {
    const page = openInventory();
    const price = (await findCard("Linen Jacket")).getByRole("textbox", { name: BLACK_M_PRICE }) as HTMLInputElement;
    await page.user.clear(price);
    await page.user.type(price, "-3{Enter}");
    expect(await screen.findByText("Enter a valid non-negative selling price")).toBeTruthy();
    expect(page.writes()).toEqual([]);
    await page.user.keyboard("{Escape}");
    expect(price.value).toBe("40");
  });

  it("shows the server's refusal when a selling price cannot be saved", async () => {
    const page = openInventory({
      api: (api) => api.patch("/api/retail/products/:id", respond(409, { message: "Price changed by another user" })),
    });
    const price = (await findCard("Cotton Tee")).getByRole("textbox", {
      name: /Selling price for Other/,
    }) as HTMLInputElement;
    await page.user.clear(price);
    await page.user.type(price, "11{Enter}");
    expect(await screen.findByText("Could not save selling price")).toBeTruthy();
    expect(screen.getByText(/Price changed by another user/)).toBeTruthy();
    expect(price.value).toBe("11");
  });

  it("archives a style only after confirmation and restores an archived one", async () => {
    const archived = { ...TEE, active: false };
    const page = openInventory({
      products: [JACKET, archived],
      api: (api) => api.patch("/api/retail/products/:id/active", { ok: true }),
    });
    const jacket = await findCard("Linen Jacket");
    await page.user.click(jacket.getByRole("button", { name: "Archive product" }));
    expect(await screen.findByText("Archive Linen Jacket? Its sales and stock history are kept.")).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);

    await page.user.click(jacket.getByRole("button", { name: "Archive product" }));
    await page.user.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Style archived")).toBeTruthy();
    await page.user.click((await findCard("Cotton Tee")).getByRole("button", { name: "Restore product" }));
    expect(await screen.findByText("Style restored")).toBeTruthy();
    expect(page.writes()).toEqual([
      { method: "PATCH", path: "/api/retail/products/11/active", body: { active: false } },
      { method: "PATCH", path: "/api/retail/products/12/active", body: { active: true } },
    ]);
  });

  it("reports a failed archive", async () => {
    const page = openInventory({
      products: [{ ...TEE, active: false }],
      api: (api) => api.patch("/api/retail/products/:id/active", respond(500, { message: "Locked" })),
    });
    await page.user.click((await findCard("Cotton Tee")).getByRole("button", { name: "Restore product" }));
    expect(await screen.findByText("Could not update style")).toBeTruthy();
  });

  it("opens the product editor filled from the card, and Add Product opens an empty one", async () => {
    const page = openInventory();
    await page.user.click((await findCard("Linen Jacket")).getByRole("button", { name: "Edit product" }));
    expect(await screen.findByRole("dialog", { name: "Edit Linen Jacket" })).toBeTruthy();
    expect((screen.getByLabelText("Item name *") as HTMLInputElement).value).toBe("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByRole("button", { name: "Add Product" }));
    expect(await screen.findByRole("dialog", { name: "Add Retail Product" })).toBeTruthy();
    expect((screen.getByLabelText("Item name *") as HTMLInputElement).value).toBe("");
  });

  it("lets a View Only user browse but not edit, archive, re-price, photograph or import", async () => {
    const page = openInventory({ role: "View Only" });
    const jacket = await findCard("Linen Jacket");
    expect(jacket.getByText("$40.00 – $45.00")).toBeTruthy();
    expect(screen.queryAllByRole("textbox", { name: /Selling price for/ })).toEqual([]);
    expect(screen.queryByText(/Edit selling prices directly/)).toBeNull();
    for (const name of ["Edit product", "Archive product", "Add photo"]) {
      expect((jacket.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole("button", { name: "Supplier Stock Import" }) as HTMLButtonElement).disabled).toBe(true);
    // Reprinting existing barcodes is not a change to the record.
    expect((jacket.getByRole("button", { name: "Reprint label" }) as HTMLButtonElement).disabled).toBe(false);
    expect(page.writes()).toEqual([]);
  });

  it("hides supplier import and receipt history from Create Only users", async () => {
    openInventory({ role: "Create Only" });
    await findCard("Linen Jacket");
    expect(screen.queryByRole("button", { name: "Supplier Stock Import" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sacks / Receipt History" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add Product" })).toBeTruthy();
  });

  it("reprints a sack's received labels from the receipt history and returns to it", async () => {
    const entry = {
      operationId: 9,
      invoiceReference: "INV-9",
      sackCode: "SACK-9",
      sackReference: null,
      deliveryReference: null,
      partialReceipt: false,
      invoiceDate: "2026-11-02",
      supplierId: 4,
      supplierName: "Atlas Textiles",
      locationId: 1,
      locationName: "Main Store",
      currency: "USD",
      purchaseTotal: "120.00",
      baseTotal: "120.00",
      voucherId: 70,
      variantCount: 1,
      unitsReceived: 6,
      invoiceFileId: null,
      createdAt: "2026-11-02T10:00:00Z",
      createdBy: "tester",
    };
    const page = openInventory({
      api: (api) => {
        api.get("/api/retail/supplier-import/history", { rows: [entry], nextOffset: null });
        api.get("/api/retail/supplier-import/history/:id", {
          ...entry,
          exchangeRate: "1",
          totalUnits: 6,
          movementsMatch: true,
          barcodesMatch: true,
          reprintAllowed: true,
          invoiceFile: null,
          items: [
            {
              rowNumber: 1,
              variantId: 101,
              barcode: "200000000101",
              quantity: 6,
              name: "Linen Jacket",
              brand: "Zara",
              category: "Jackets",
              color: "Black",
              size: "M",
            },
          ],
        });
      },
    });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: "Sacks / Receipt History" }));
    await page.user.click(await screen.findByRole("button", { name: "View" }));
    await page.user.click(await screen.findByRole("button", { name: "Print sack labels" }));
    const labels = within(await screen.findByTestId("retail-label-dialog"));
    expect(labels.getByText("6 received-unit labels remaining")).toBeTruthy();
    expect(labels.getByRole("button", { name: "Print next batch (6)" })).toBeTruthy();
    await page.user.click(labels.getByRole("button", { name: "Done / skip printing" }));
    expect(await screen.findByRole("dialog", { name: "Sacks & supplier stock receipts" })).toBeTruthy();
    expect(page.writes()).toEqual([]);
  });
});
