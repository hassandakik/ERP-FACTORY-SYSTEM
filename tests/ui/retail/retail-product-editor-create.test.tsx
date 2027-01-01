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
    expect(screen.queryByLabelText("Item name *")).toBeNull();
    await choose(page, screen.getByRole("combobox", { name: "Brand" }), "Zara");
    await setField(page, "Category", "Tops");
    await setField(page, "Color *", "Blue");
    await setField(page, "Size *", "M");
    await setField(page, "Cost", "4.5");
    await setField(page, "Selling price", "12");
    // The editor no longer offers a low-stock input; new variants keep the default threshold.
    expect(screen.queryByLabelText("Low stock")).toBeNull();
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
          code: expect.stringMatching(/^RTL-[0-9a-f-]{36}$/),
          name: "Tops",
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
              lowStockThreshold: 0,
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

  it("assigns different hidden codes to unnamed products in the same category", async () => {
    const page = openEditor({ api: (api) => api.post("/api/retail/products", { id: 5 }) });
    for (let n = 1; n <= 2; n++) {
      await setField(page, "Category", "Tops");
      await setField(page, "Size *", "M");
      await page.user.click(screen.getByRole("button", { name: SAVE.name }));
      await waitFor(() => expect(page.onOpenChange).toHaveBeenCalledTimes(n));
      if (n === 1) page.reopen();
    }
    const sent = page.sent("POST", "/api/retail/products") as { code: string; name: string }[];
    expect(sent.map((row) => row.name)).toEqual(["Tops", "Tops"]);
    expect(new Set(sent.map((row) => row.code)).size).toBe(2);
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
    await page.user.click(screen.getByRole("combobox", { name: "Brand" }));
    await page.user.type(screen.getByRole("combobox", { name: "Search brands" }), " Mango {Enter}");
    expect(await screen.findByText("Brand added")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Search brands" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Brand" })).toHaveTextContent("Mango");
    await setField(page, "Size *", "One");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.sent("POST", "/api/retail/brands")).toEqual([{ name: "Mango" }]);
    expect(page.sent("POST", "/api/retail/products")[0]).toMatchObject({
      brandId: 31,
      name: "Mango",
      code: expect.stringMatching(/^RTL-[0-9a-f-]{36}$/),
    });
  });

  it("selects an existing normalized brand by Enter without creating a duplicate", async () => {
    const page = openEditor();
    await page.user.click(screen.getByRole("combobox", { name: "Brand" }));
    await page.user.type(screen.getByRole("combobox", { name: "Search brands" }), " zArA {Enter}");
    expect(screen.getByRole("combobox", { name: "Brand" })).toHaveTextContent("Zara");
    expect(page.sent("POST", "/api/retail/brands")).toEqual([]);
  });

  it("reports a brand the server refuses", async () => {
    const page = openEditor({
      api: (api) => api.post("/api/retail/brands", respond(409, { message: "Brand exists" })),
    });
    await page.user.click(screen.getByRole("combobox", { name: "Brand" }));
    await page.user.type(screen.getByRole("combobox", { name: "Search brands" }), "Refused{Enter}");
    expect(await screen.findByText("Could not add brand")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Search brands" })).toBeTruthy();
  });

  it.each([
    ["a variant without a size", async () => undefined, "Every variant needs a color and size"],
    [
      "a variant without a colour",
      async (page: ReturnType<typeof openEditor>) => {
        await setField(page, "Size *", "M");
        await setField(page, "Color *", "  ");
      },
      "Every variant needs a color and size",
    ],
  ])("refuses to save with %s and sends nothing", async (_case, fill, message) => {
    const page = openEditor();
    await fill(page);
    await waitFor(() => expect(screen.getByRole("button", { name: SAVE.name })).toBeEnabled());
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
    await setField(page, "Size *", "M");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    expect(await screen.findByText("Could not save product")).toBeTruthy();
    expect(screen.getByText(/Barcode already used/)).toBeTruthy();
    expect(page.onOpenChange).not.toHaveBeenCalled();
    expect(field("Size *").value).toBe("M");
  });

  it("lets Create Only add a product without opening stock or new brands", async () => {
    const page = openEditor({ role: "Create Only", api: (api) => api.post("/api/retail/products", { id: 5 }) });
    await page.user.click(screen.getByRole("combobox", { name: "Brand" }));
    await page.user.type(screen.getByRole("combobox", { name: "Search brands" }), "Zara{Enter}");
    expect(page.sent("POST", "/api/retail/brands")).toHaveLength(0);
    expect(screen.queryByText("Stock by location")).toBeNull();
    await setField(page, "Size *", "S");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.sent("POST", "/api/retail/products")[0]).toMatchObject({
      brandId: 7,
      variants: [{ color: "Default", size: "S", stocks: [] }],
    });
  });

  it("starts empty again after being closed with unsaved changes", async () => {
    const page = openEditor();
    await setField(page, "Category", "Draft category");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    // Typed values are only thrown away once the question is answered.
    expect(page.onOpenChange).not.toHaveBeenCalled();
    await page.user.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(page.onOpenChange).toHaveBeenCalledWith(false));
    page.reopen();
    expect(field("Category").value).toBe("");
    expect(field("Color *").value).toBe("Default");
  });
});
