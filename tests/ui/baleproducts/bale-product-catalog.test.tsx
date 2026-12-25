/** Catalog work: categories, product deletion, filters, label colours, order sheets and the Excel import. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { workbookFile, type Cell } from "../inventory/importStockItemsPage";
import { answer, choose, fill, menu } from "../pageControls";
import { respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { CATEGORIES, PRODUCTS, openProducts, product } from "./baleProductsPage";

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  files = captureDownloads();
});
afterEach(() => files.restore());

const IMPORT = `${PRODUCTS}/import-excel`;
const actions = (page: RenderedPage, item: string) => menu(page, "button-actions-menu", item);

describe("categories", () => {
  async function openCategories(api: NonNullable<RenderPageOptions["api"]>) {
    const page = await openProducts({ api });
    await actions(page, "menu-manage-categories");
    return page;
  }

  it("adds, renames and deletes a category", async () => {
    const page = await openCategories((api) => {
      api.post(CATEGORIES, {});
      api.patch(`${CATEGORIES}/1`, {});
      api.delete(`${CATEGORIES}/1`, {});
    });
    await page.user.type(screen.getByTestId("input-new-category"), " Shoes {Enter}");
    expect(await screen.findByText("Category created")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-edit-category-1"));
    await page.user.type(screen.getByTestId("input-edit-category-1"), " new{Escape}");
    expect(screen.getByTestId("text-category-1")).toHaveTextContent("Tops");
    await page.user.click(screen.getByTestId("button-edit-category-1"));
    await page.user.type(screen.getByTestId("input-edit-category-1"), " new{Enter}");
    expect(await screen.findByText("Category updated")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-delete-category-1"));
    await answer(page, "Cancel");
    await page.user.click(screen.getByTestId("button-delete-category-1"));
    await answer(page, "Delete");
    expect(await screen.findByText("Category deleted")).toBeInTheDocument();
    expect(page.sent("POST", CATEGORIES)).toEqual([expect.objectContaining({ name: "Shoes" })]);
    expect(page.sent("PATCH", `${CATEGORIES}/1`)).toEqual([expect.objectContaining({ name: "Tops new" })]);
    expect(page.sent("DELETE", `${CATEGORIES}/1`)).toHaveLength(1);
  });

  it("shows refusals and the members of a category", async () => {
    const page = await openCategories((api) => {
      api.post(CATEGORIES, respond(409, { message: "Name exists" }));
      api.patch(`${CATEGORIES}/2`, respond(409, { message: "Locked name" }));
      api.delete(`${CATEGORIES}/2`, respond(409, { message: "Category in use" }));
    });
    await page.user.click(screen.getByTestId("button-expand-category-2"));
    expect(screen.getByTestId("row-cat-product-2")).toHaveTextContent("Trousers");
    await page.user.click(screen.getByTestId("button-expand-category-2"));
    expect(screen.queryByTestId("row-cat-product-2")).toBeNull();
    fill("input-new-category", "Tops");
    await page.user.click(screen.getByTestId("button-add-category"));
    expect(await screen.findByText("Name exists")).toBeInTheDocument();
    expect(screen.getByTestId("input-new-category")).toHaveValue("Tops");
    await page.user.click(screen.getByTestId("button-edit-category-2"));
    await page.user.click(screen.getByTestId("button-save-category-2"));
    expect(await screen.findByText("Locked name")).toBeInTheDocument();
    await page.user.click(
      within(screen.getByTestId("input-edit-category-2").parentElement ?? document.body).getByRole("button", {
        name: "Cancel",
      })
    );
    await page.user.click(screen.getByTestId("button-delete-category-2"));
    await answer(page, "Delete");
    expect(await screen.findByText("Category in use")).toBeInTheDocument();
  });
});

describe("products", () => {
  it("sends every changed field, and nothing when nothing changed", async () => {
    const url = `${PRODUCTS}/1/cascade-update`;
    const page = await openProducts({
      api: (api) => api.post(url, { product: product(1, "Polo"), balesUpdated: 4 }),
    });
    await page.user.click(screen.getByTestId("button-edit-product-1"));
    await page.user.click(await screen.findByTestId("button-save-edit-product"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-edit-product-1"));
    fill("input-edit-product-name", "Polo");
    fill("input-edit-product-articleCode", "ART9");
    fill("input-edit-product-weight", "40");
    fill("input-edit-product-source", "");
    fill("input-edit-product-description", "cotton");
    await choose(page, "select-edit-product-category", "Bottoms");
    await page.user.click(screen.getByTestId("button-save-edit-product"));
    expect(await screen.findByText("4 bale(s) also updated")).toBeInTheDocument();
    expect(page.sent("POST", url)).toEqual([
      expect.objectContaining({
        name: "Polo",
        articleCode: "ART9",
        weightPerBaleKg: 40,
        categoryId: 2,
        source: null,
        description: "cotton",
      }),
    ]);
    expect(page.sent("POST", url)[0]).not.toHaveProperty("sellingPrice");
  });

  it("keeps the editor when a deletion is refused, then deletes", async () => {
    const page = await openProducts({
      api: (api) => api.delete(`${PRODUCTS}/1`, respond(409, { message: "Product has bales" })),
    });
    await page.user.click(screen.getByTestId("button-edit-product-1"));
    await page.user.click(await screen.findByTestId("button-delete-edit-product"));
    await answer(page, "Delete");
    expect(await screen.findByText("Product has bales")).toBeInTheDocument();
    page.api.delete(`${PRODUCTS}/1`, { success: true });
    await page.user.click(await screen.findByTestId("button-delete-edit-product"));
    await answer(page, "Delete");
    expect(await screen.findByText("Product deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("narrows the list by category, weight and missing price", async () => {
    const page = await openProducts();
    await choose(page, "select-filter-category", "Bottoms");
    expect(screen.queryByTestId("row-product-1")).toBeNull();
    await choose(page, "select-filter-category", "All categories");
    await choose(page, "select-filter-weight", "45.00 kg");
    expect(screen.queryByTestId("row-product-2")).toBeNull();
    await choose(page, "select-filter-weight", "All weights");
    await menu(page, "button-filters-dropdown", "menu-filter-unpriced");
    expect(screen.queryByTestId("row-product-1")).toBeNull();
    expect(screen.getByTestId("row-product-2")).toBeInTheDocument();
  });

  it("unhides the selected hidden products, and says when it could not", async () => {
    const url = `${PRODUCTS}/bulk-toggle-active`;
    const page = await openProducts({ api: (api) => api.post(url, respond(409, { message: "Busy" })) });
    await menu(page, "button-filters-dropdown", "menu-filter-hidden");
    await page.user.click(await screen.findByTestId("checkbox-select-all-hidden"));
    await page.user.click(screen.getByTestId("button-bulk-unhide"));
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    page.api.post(url, {});
    await page.user.click(screen.getByTestId("button-unhide-product-3"));
    expect(await screen.findByText("Products unhidden")).toBeInTheDocument();
    expect(page.sent("POST", url)).toEqual(
      Array.from({ length: 2 }, () => expect.objectContaining({ ids: [3], active: true }))
    );
  });
});

describe("files", () => {
  it("exports the sources, the template and both order sheets", async () => {
    const page = await openProducts();
    for (const item of [
      "menu-export-product-sources",
      "menu-download-template",
      "menu-export-selling-price",
      "menu-export-no-prices",
    ]) {
      const before = files.files.length;
      await actions(page, item);
      await waitFor(() => expect(files.files.length).toBe(before + 1), { timeout: 8000 });
    }
    const { read, utils } = await import("@/lib/excelHelper");
    const book = await read(await files.files[0].blob.arrayBuffer(), { type: "array" });
    expect(utils.sheet_to_json(book.Sheets[book.SheetNames[0]])).toMatchObject([
      { "Article Code": "ART1", Source: "UK" },
      { "Article Code": "ART2" },
      { "Article Code": "ART3" },
    ]);
  });

  async function pick(rows: Cell[][], api?: RenderPageOptions["api"]) {
    const page = await openProducts({ api });
    await page.user.upload(screen.getByTestId("input-import-file"), await workbookFile(rows));
    return page;
  }
  async function confirmImport(page: Awaited<ReturnType<typeof pick>>) {
    const button = await screen.findByTestId("button-confirm-import");
    // The dialog takes clicks only once it has become the top layer.
    await waitFor(() => expect(getComputedStyle(button).pointerEvents).not.toBe("none"));
    await page.user.click(button);
  }
  const good: Cell[][] = [
    ["Article Code", "Name", "Category", "Weight Per Bale", "Selling Price"],
    ["ART1", "Shirts", "Tops", 45, 22],
    ["", "No code", "", null, null],
  ];

  it("previews the usable rows, then imports the file", async () => {
    const page = await pick(good, (api) =>
      api.post(IMPORT, {
        created: 1,
        updated: 2,
        pricesUpdated: 2,
        skippedNoArticleCode: 1,
        detectedColumns: { articleCode: "Article Code", sellingPrice: "Selling Price" },
      })
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("1 row(s) missing required Article Code or Name")).toBeInTheDocument();
    expect(dialog.getByRole("row", { name: /ART1 Shirts Tops/ })).toBeInTheDocument();
    await confirmImport(page);
    expect(await screen.findByText(/1 created, 2 updated, 2 with prices/)).toBeInTheDocument();
    expect(page.sent("POST", IMPORT)).toHaveLength(1);
  });

  it.each([
    [
      { created: 0, updated: 0, skippedNoArticleCode: 2, detectedColumns: { name: "Name" } },
      /No products were matched/,
    ],
    [{ created: 0, updated: 2, detectedColumns: { articleCode: "Article Code" } }, /No price columns found/],
    [{ sourcesUpdated: 3, detectedColumns: { articleCode: "Article Code", source: "Source" } }, /3 sources saved/],
  ])("explains the import result %#", async (result, message) => {
    const page = await pick(good, (api) => api.post(IMPORT, result));
    await confirmImport(page);
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("keeps the preview when the server refuses the file, and can be cancelled", async () => {
    const page = await pick(good, (api) => api.post(IMPORT, respond(400, { message: "Duplicate codes" })));
    await confirmImport(page);
    expect(await screen.findByText("Duplicate codes")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-import"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says that a file has no rows, and refuses a file with costs", async () => {
    const page = await pick([["Article Code", "Name"]]);
    expect(await screen.findByText("Excel file is empty")).toBeInTheDocument();
    await page.user.upload(
      screen.getByTestId("input-import-file"),
      await workbookFile([
        ["Article Code", "Name", "Cost Price"],
        ["ART1", "Shirts", 5],
      ])
    );
    expect(await screen.findByText(/Remove the Production Price/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
