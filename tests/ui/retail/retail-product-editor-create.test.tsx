/**
 * Creating a Retail product: the exact request the editor sends for a product
 * with several variants and location stock, inline brand creation, validation
 * that sends nothing, server refusals, and the Create Only role's limits.
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../fakeApi";
import { choose, field, openEditor, SAVE, setField } from "./retail-product-editor-fixtures";

const VARIANT_DEFAULTS = { imageUrls: [], barcode: "", sku: null, active: true };

describe("Retail product editor: create", () => {
  it("creates a product with two variants and stock at two locations", async () => {
    const page = openEditor({ api: (api) => api.post("/api/retail/products", respond(201, { id: 5 })) });
    expect(screen.getByRole("dialog", { name: "Add Retail Product" })).toBeTruthy();
    await setField(page, "Item name *", "  Classic Tee ");
    await choose(page, screen.getByRole("combobox", { name: "Brand" }), "Zara");
    await setField(page, "Category", "Tops");
    await setField(page, "Color *", "Blue");
    await setField(page, "Size *", "M");
    await setField(page, "Cost", "4.5");
    await setField(page, "Selling price", "12");
    await setField(page, "Low stock", "3");
    // Closed locations are not offered for stock.
    await page.user.click(screen.getByRole("combobox", { name: "Stock location" }));
    expect(screen.queryByRole("option", { name: "Closed Shop" })).toBeNull();
    await page.user.click(screen.getByRole("option", { name: "Main Store" }));
    await setField(page, "Quantity at this location", "10");
    await page.user.click(screen.getByRole("button", { name: "+ Location" }));
    await choose(page, screen.getAllByRole("combobox", { name: "Stock location" })[1], "City Mall");
    await setField(page, "Quantity at this location", "2", 1);
    await page.user.click(screen.getByRole("button", { name: "+ Location" }));
    // A third, unused row can be removed again.
    const removers = screen.getAllByRole("button", { name: "Remove location" });
    expect(removers).toHaveLength(3);
    await page.user.click(removers[2]);

    await page.user.click(screen.getByRole("button", { name: "Add variant" }));
    await setField(page, "Color *", "Red", 1);
    await setField(page, "Size *", "L", 1);
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));

    await waitFor(() => expect(page.onOpenChange).toHaveBeenCalledWith(false));
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/retail/products",
        body: {
          code: "RTL-zara-classic-tee",
          name: "Classic Tee",
          brandId: 7,
          category: "Tops",
          description: null,
          imageUrls: [],
          active: true,
          variants: [
            {
              ...VARIANT_DEFAULTS,
              color: "Blue",
              size: "M",
              cost: 4.5,
              sellingPrice: 12,
              lowStockThreshold: 3,
              stocks: [
                { locationId: 1, quantity: 10 },
                { locationId: 2, quantity: 2 },
              ],
            },
            {
              ...VARIANT_DEFAULTS,
              color: "Red",
              size: "L",
              cost: 0,
              sellingPrice: 0,
              lowStockThreshold: 0,
              stocks: [],
            },
          ],
        },
      },
    ]);
    expect(await screen.findByText("Product created")).toBeTruthy();
  });

  it("removes an unsaved extra variant before saving", async () => {
    const page = openEditor({ api: (api) => api.post("/api/retail/products", { id: 5 }) });
    await page.user.click(screen.getByRole("button", { name: "Add variant" }));
    expect(screen.getAllByLabelText("Color *")).toHaveLength(2);
    await page.user.click(screen.getAllByRole("button", { name: "Remove variant" })[1]);
    expect(screen.getAllByLabelText("Color *")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Remove variant" })).toBeNull();
  });

  it("adds a brand inline and saves the product under it", async () => {
    const page = openEditor({
      api: (api) => {
        api.post("/api/retail/brands", { id: 31, name: "Mango", isNoBrand: false });
        api.post("/api/retail/products", { id: 5 });
      },
    });
    await page.user.click(screen.getByRole("button", { name: "Add brand" }));
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await page.user.type(screen.getByRole("textbox", { name: "New brand name" }), " Mango {Enter}");
    expect(await screen.findByText("Brand added")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "New brand name" })).toBeNull();
    await setField(page, "Item name *", "Scarf");
    await setField(page, "Size *", "One");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.sent("POST", "/api/retail/brands")).toEqual([{ name: "Mango" }]);
    expect(page.sent("POST", "/api/retail/products")[0]).toMatchObject({
      brandId: 31,
      code: "RTL-other-no-brand-scarf",
    });
  });

  it("reports a brand the server refuses", async () => {
    const page = openEditor({
      api: (api) => api.post("/api/retail/brands", respond(409, { message: "Brand exists" })),
    });
    await page.user.click(screen.getByRole("button", { name: "Add brand" }));
    await page.user.type(screen.getByRole("textbox", { name: "New brand name" }), "Zara");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Could not add brand")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "New brand name" })).toBeTruthy();
  });

  it.each([
    ["no item name", async () => undefined, "Item name is required"],
    [
      "a variant without a size",
      async (page: ReturnType<typeof openEditor>) => setField(page, "Item name *", "Tee"),
      "Every variant needs a color and size",
    ],
    [
      "a variant without a colour",
      async (page: ReturnType<typeof openEditor>) => {
        await setField(page, "Item name *", "Tee");
        await setField(page, "Size *", "M");
        await setField(page, "Color *", "  ");
      },
      "Every variant needs a color and size",
    ],
  ])("refuses to save with %s and sends nothing", async (_case, fill, message) => {
    const page = openEditor();
    await fill(page);
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    expect(await screen.findByText("Could not save product")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(page.writes()).toEqual([]);
    expect(page.onOpenChange).not.toHaveBeenCalled();
  });

  it("keeps the dialog open when the server refuses the product", async () => {
    const page = openEditor({
      api: (api) => api.post("/api/retail/products", respond(409, { message: "Barcode already used" })),
    });
    await setField(page, "Item name *", "Tee");
    await setField(page, "Size *", "M");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    expect(await screen.findByText("Could not save product")).toBeTruthy();
    expect(screen.getByText(/Barcode already used/)).toBeTruthy();
    expect(page.onOpenChange).not.toHaveBeenCalled();
    expect(field("Item name *").value).toBe("Tee");
  });

  it("lets Create Only add a product without opening stock or new brands", async () => {
    const page = openEditor({ role: "Create Only", api: (api) => api.post("/api/retail/products", { id: 5 }) });
    expect(screen.queryByRole("button", { name: "Add brand" })).toBeNull();
    expect(screen.queryByText("Stock by location")).toBeNull();
    await setField(page, "Item name *", "Tee");
    await setField(page, "Size *", "S");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.sent("POST", "/api/retail/products")[0]).toMatchObject({
      brandName: "Other / No Brand",
      variants: [{ color: "Default", size: "S", stocks: [] }],
    });
  });

  it("starts empty again after being closed with unsaved changes", async () => {
    const page = openEditor();
    await setField(page, "Item name *", "Draft name");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.onOpenChange).toHaveBeenCalledWith(false);
    page.reopen();
    expect(field("Item name *").value).toBe("");
    expect(field("Color *").value).toBe("Default");
  });
});
