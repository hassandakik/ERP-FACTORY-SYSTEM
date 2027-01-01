/**
 * Editing an existing Retail product: the editor starts from the saved product,
 * protects printed barcodes behind a confirmation, sends the stock it loaded so
 * the server can refuse edits over newer sales, and reorders photos.
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RetailProduct } from "@/pages/retail/retailInventoryTypes";
import { JACKET, TEE } from "./retail-inventory-fixtures";
import { field, openEditor, SAVE, setField } from "./retail-product-editor-fixtures";

const SAVED: RetailProduct = {
  ...JACKET,
  description: "Lined",
  imageUrls: ["/api/retail/media/1", "/api/retail/media/2"],
  variants: [
    { ...JACKET.variants[0], imageUrls: ["/api/retail/media/5", "/api/retail/media/6"], sku: "SKU-1" },
    JACKET.variants[1],
    { ...JACKET.variants[2], stocks: [] },
  ],
};

const unchangedVariant = (index: number) => {
  const row = SAVED.variants[index];
  return {
    id: row.id,
    color: row.color,
    size: row.size,
    imageUrls: row.imageUrls,
    barcode: row.barcode,
    sku: row.sku,
    cost: row.cost,
    sellingPrice: row.sellingPrice,
    lowStockThreshold: row.lowStockThreshold,
    active: true,
    stocks: row.stocks.map((stock) => ({
      locationId: stock.locationId,
      quantity: stock.quantity,
      expectedQuantity: stock.quantity,
    })),
  };
};

describe("Retail product editor: edit", () => {
  it("saves changes with the stock it loaded and the reordered photos", async () => {
    const page = openEditor({ product: SAVED, api: (api) => api.patch("/api/retail/products/:id", { id: 11 }) });
    expect(screen.getByRole("dialog", { name: "Edit Linen Jacket" })).toBeTruthy();
    expect(field("Item name *").value).toBe("Linen Jacket");
    expect(screen.getByRole("combobox", { name: "Brand" }).textContent).toBe("Zara");
    // Saved variants cannot be removed from here; archive them from the product page instead.
    expect(screen.queryByRole("button", { name: "Remove variant" })).toBeNull();

    await setField(page, "Item name *", "Linen Jacket II");
    await setField(page, "Selling price", "41", 0);
    await setField(page, "Quantity at this location", "4", 0);
    await page.user.click(screen.getByRole("button", { name: "Set product photo 2 as main image" }));
    await page.user.click(screen.getByRole("button", { name: "Set variant photo 2 as main image" }));
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));

    await waitFor(() => expect(page.onOpenChange).toHaveBeenCalledWith(false));
    expect(page.writes()).toEqual([
      {
        method: "PATCH",
        path: "/api/retail/products/11",
        body: {
          code: "RTL-11",
          name: "Linen Jacket II",
          brandId: 7,
          category: "Jackets",
          description: "Lined",
          imageUrls: ["/api/retail/media/2", "/api/retail/media/1"],
          active: true,
          variants: [
            {
              ...unchangedVariant(0),
              imageUrls: ["/api/retail/media/6", "/api/retail/media/5"],
              sellingPrice: 41,
              stocks: [
                { locationId: 1, quantity: 4, expectedQuantity: 3 },
                { locationId: 2, quantity: 2, expectedQuantity: 2 },
              ],
            },
            unchangedVariant(1),
            { ...unchangedVariant(2), stocks: [] },
          ],
        },
      },
    ]);
    expect(await screen.findByText("Product updated")).toBeTruthy();
  });

  it("only lets a printed barcode change after the user confirms", async () => {
    const page = openEditor({ product: SAVED, api: (api) => api.patch("/api/retail/products/:id", { id: 11 }) });
    const barcode = field("Barcode", 0);
    expect(barcode.readOnly).toBe(true);
    await page.user.click(screen.getAllByRole("button", { name: "Change" })[0]);
    expect(
      await screen.findByText("Printed labels with the old barcode will stop scanning. Change this barcode?")
    ).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(field("Barcode", 0).readOnly).toBe(true);

    await page.user.click(screen.getAllByRole("button", { name: "Change" })[0]);
    await page.user.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(field("Barcode", 0).readOnly).toBe(false));
    expect(screen.getAllByRole("button", { name: "Change" })).toHaveLength(2);
    await setField(page, "Barcode", " NEW-101 ", 0);
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("PATCH", "/api/retail/products/11")).toHaveLength(1));
    const body = page.sent("PATCH", "/api/retail/products/11")[0] as { variants: Array<{ barcode: string }> };
    expect(body.variants.map((row) => row.barcode)).toEqual(["NEW-101", "200000000102", "200000000103"]);
  });

  it("keeps a product without a brand under Other / No Brand", async () => {
    const page = openEditor({ product: TEE, api: (api) => api.patch("/api/retail/products/:id", { id: 12 }) });
    await waitFor(() => expect(screen.getByRole("button", { name: SAVE.name })).toBeEnabled());
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("PATCH", "/api/retail/products/12")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/retail/products/12")[0]).toMatchObject({
      code: "RTL-12",
      brandName: "Other / No Brand",
      category: "Shirts",
      description: null,
    });
  });

  it("removes product photos, promoting the next one to main", async () => {
    const page = openEditor({ product: SAVED });
    await screen.findByAltText("Product photo 2");
    await page.user.click(screen.getByRole("button", { name: "Remove product photo 1" }));
    await waitFor(() => expect(screen.queryByAltText("Product photo 2")).toBeNull());
    expect(screen.getByAltText("Product photo 1").getAttribute("src")).toBe("/api/retail/media/2?v=2&size=thumb");
  });

  it("restores the saved product, discarding unsaved edits, when reopened", async () => {
    const page = openEditor({ product: SAVED });
    await setField(page, "Item name *", "Scratch");
    await setField(page, "Category", "");
    page.reopen();
    expect(field("Item name *").value).toBe("Linen Jacket");
    expect(field("Category").value).toBe("Jackets");
    page.reopen(TEE);
    expect(field("Item name *").value).toBe("Cotton Tee");
    expect(page.writes()).toEqual([]);
  });
});
