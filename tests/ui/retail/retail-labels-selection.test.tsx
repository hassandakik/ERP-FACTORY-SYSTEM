/**
 * Choosing barcodes to print from the Retail inventory: reprinting one product,
 * ticking product cards into the bottom selection bar, selecting every
 * matching variant across pages, and the label job that is finally printed.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogPage, findCard, JACKET, openInventory, TEE, product, stocked, MAIN } from "./retail-inventory-fixtures";
import { installPrintStubs, serverLabel } from "./retail-labels-fixtures";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function labelDialog() {
  return within(screen.getByTestId("retail-label-dialog"));
}

describe("Retail inventory label selection", () => {
  it("reprints one product's matching variants, one label per unit in stock", async () => {
    const printer = installPrintStubs();
    const page = openInventory({
      api: (api) =>
        api.post("/api/retail/labels", { labels: [serverLabel(101, 5), serverLabel(102, 1, { size: "L" })] }),
    });
    await page.user.click((await findCard("Linen Jacket")).getByRole("button", { name: "Reprint label" }));
    const dialog = labelDialog();
    expect(dialog.getByText("Zara · Jackets · Black · M")).toBeTruthy();
    expect(dialog.getByText("Zara · Jackets · Black · L")).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Print labels (2)" })).toBeTruthy();
    await page.user.click(dialog.getByRole("button", { name: "One per unit in stock" }));
    expect(
      dialog.getAllByRole("textbox", { name: "Copies" }).map((input) => (input as HTMLInputElement).value)
    ).toEqual(["5", "1"]);
    await page.user.click(dialog.getByRole("button", { name: "Print labels (6)" }));

    await waitFor(() => expect(printer.print).toHaveBeenCalledTimes(1));
    expect(page.sent("POST", "/api/retail/labels")).toEqual([
      {
        layout: "thermal-58x40",
        includeBarcodeSvg: true,
        items: [
          { variantId: 101, copies: 5 },
          { variantId: 102, copies: 1 },
        ],
      },
    ]);
    const blackM = {
      brand: "Zara",
      category: "Jackets",
      variant: "Black · M",
      digits: "200000000101",
      barcodeImage: true,
    };
    expect(printer.sheets[0]).toEqual([
      ...Array(5).fill(blackM),
      { ...blackM, variant: "Black · L", digits: "200000000102" },
    ]);
    printer.afterPrint();
    await waitFor(() => expect(screen.queryByTestId("retail-label-dialog")).toBeNull());
    expect(document.getElementById("retail-label-print-root")).toBeNull();
  });

  it("collects ticked products in the selection bar and prints them together", async () => {
    const printer = installPrintStubs();
    const page = openInventory({
      api: (api) =>
        api.post("/api/retail/labels", ({ body }) => ({
          labels: (body as { items: Array<{ variantId: number; copies: number }> }).items.map((item) =>
            serverLabel(item.variantId, item.copies)
          ),
        })),
    });
    await page.user.click(
      (await findCard("Linen Jacket")).getByRole("checkbox", { name: "Select variants of Linen Jacket" })
    );
    expect(await screen.findByText("Selected for labels: 2")).toBeTruthy();
    await page.user.click(
      (await findCard("Cotton Tee")).getByRole("checkbox", { name: "Select variants of Cotton Tee" })
    );
    expect(await screen.findByText("Selected for labels: 3")).toBeTruthy();
    expect(screen.getByText("Bulk actions · 3 selected")).toBeTruthy();
    // Unticking a product removes only its variants.
    await page.user.click(
      (await findCard("Cotton Tee")).getByRole("checkbox", { name: "Select variants of Cotton Tee" })
    );
    expect(await screen.findByText("Selected for labels: 2")).toBeTruthy();
    await page.user.click(
      (await findCard("Cotton Tee")).getByRole("checkbox", { name: "Select variants of Cotton Tee" })
    );

    await page.user.click(screen.getByRole("button", { name: "Print labels" }));
    const dialog = labelDialog();
    expect(dialog.getByText("Other / No Brand · Shirts · White · S")).toBeTruthy();
    await page.user.click(dialog.getByRole("button", { name: "Print labels (3)" }));
    await waitFor(() => expect(printer.print).toHaveBeenCalledTimes(1));
    expect(page.sent("POST", "/api/retail/labels")).toEqual([
      {
        layout: "thermal-58x40",
        includeBarcodeSvg: true,
        items: [
          { variantId: 101, copies: 1 },
          { variantId: 102, copies: 1 },
          { variantId: 201, copies: 1 },
        ],
      },
    ]);
    expect(printer.sheets[0].map((label) => label.digits)).toEqual(["200000000101", "200000000102", "200000000201"]);

    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    const bar = within(screen.getByText("Selected for labels: 3").parentElement as HTMLElement);
    await page.user.click(bar.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(screen.queryByText(/Selected for labels/)).toBeNull());
  });

  it("selects the loaded products, then every matching variant across all catalog pages", async () => {
    const pageTwo = product({ id: 20, name: "Wool Scarf", variants: [stocked(301, "Grey", "One", [[MAIN, 4]])] });
    const page = openInventory({
      products: (query) =>
        catalogPage(query.get("page") === "2" ? [pageTwo] : [JACKET, TEE], {
          page: Number(query.get("page")),
          total: 3,
          totalPages: 2,
        }),
    });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: "Select loaded products" }));
    expect(await screen.findByText("Selected for labels: 3")).toBeTruthy();
    await page.user.click(screen.getByRole("button", { name: "Select all matching" }));
    expect(await screen.findByText("Selected for labels: 4")).toBeTruthy();
    const pages = page.api.callsTo("GET", "/api/retail/products-page").map((call) => call.query.get("page"));
    expect(pages.slice(-2)).toEqual(["1", "2"]);
    await page.user.click(screen.getByRole("button", { name: "Print labels" }));
    expect(labelDialog().getByText("Zara · Jackets · Grey · One")).toBeTruthy();
    expect(labelDialog().getByRole("button", { name: "Print labels (4)" })).toBeTruthy();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a selection when the catalog changes while pages are walked", async () => {
    const page = openInventory({
      products: (query) =>
        catalogPage([JACKET], {
          page: Number(query.get("page")),
          total: 2,
          totalPages: query.get("page") === "2" ? 3 : 2,
        }),
    });
    await findCard("Linen Jacket");
    await page.user.click(screen.getByRole("button", { name: "Select all matching" }));
    expect(await screen.findByText("Could not select all barcodes")).toBeTruthy();
    expect(screen.getByText("Inventory changed during selection. Please try again.")).toBeTruthy();
    expect(screen.queryByText(/Selected for labels/)).toBeNull();
  });

  it("says when nothing matches a select-all", async () => {
    const page = openInventory({
      products: (query) => catalogPage(query.get("page") ? [{ ...TEE, variants: [] }] : [], { totalPages: 1 }),
    });
    await findCard("Cotton Tee");
    await page.user.click(screen.getByRole("button", { name: "Select all matching" }));
    expect(await screen.findByText("No matching barcode variants")).toBeTruthy();
  });

  it("will not reprint a product with no variants matching the filters", async () => {
    const page = openInventory({ products: [{ ...TEE, variants: [] }] });
    const tee = await findCard("Cotton Tee");
    expect((tee.getByRole("button", { name: "Reprint label" }) as HTMLButtonElement).disabled).toBe(true);
    expect((tee.getByRole("checkbox", { name: "Select variants of Cotton Tee" }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(page.writes()).toEqual([]);
  });
});
