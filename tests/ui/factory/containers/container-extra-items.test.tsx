/**
 * Extra items for one loading's container: access, the article picker with agreed / selling prices,
 * exact PUT / DELETE requests and the Excel panel (a real .xlsx in, the template out; only downloadBlob mocked).
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ExcelJS, readFromBuffer } from "@/lib/excelHelper";
import { ContainerExtraItemsDialog } from "@/pages/factory/container-extra-items-dialog/ContainerExtraItemsDialog";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));

const EXTRAS = "/api/factory/customer-orders/44/container-extra-items";
const PRODUCTS = [
  { id: 1, articleCode: "CR-01", name: "Cream Rugs", sellingPrice: "45" },
  { id: 2, articleCode: "bl-02 ", name: "Blue Linen", sellingPrice: "0" },
  { id: 3, articleCode: "OLD-9", name: "Retired Mix", active: false },
  { id: 4, articleCode: null, name: "No code" },
  { id: 5, articleCode: "GR-03", name: "Green Cotton", sellingPrice: null },
];
const SAVED = [
  { articleCode: "CR-01", productName: "Cream Rugs", expectedQty: 3, pricePerBale: "45" },
  { articleCode: "GR-03", productName: "Green Cotton", expectedQty: 2, pricePerBale: "0" },
];

interface ExtraOptions extends RenderPageOptions {
  status?: string;
}

function mount(options: ExtraOptions = {}): RenderedPage {
  const { status = "LOADING", ...rest } = options;
  return renderPage(<ContainerExtraItemsDialog orderId={44} customerId={40} status={status} />, {
    appMode: "factory",
    ...rest,
    api: (api) => {
      api.get(EXTRAS, SAVED);
      api.get("/api/factory/bale-products", PRODUCTS);
      api.get(`${EXTRAS}/prices`, [{ article_code: "bl-02", price_per_bale: "30.5" }]);
      api.put(EXTRAS, { success: true });
      api.delete(`${EXTRAS}/:code`, { success: true });
      rest.api?.(api);
    },
  });
}

async function openDialog(options: ExtraOptions = {}): Promise<{ page: RenderedPage; dialog: HTMLElement }> {
  const page = mount(options);
  await page.user.click(await screen.findByRole("button", { name: "Add Container Items" }));
  const dialog = await screen.findByRole("dialog", { name: "Additional items for Loading #44" });
  await within(dialog).findByText("CR-01 — Cream Rugs");
  return { page, dialog };
}

async function workbook(rows: unknown[][], name = "extras.xlsx"): Promise<File> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Additional Items");
  rows.forEach((row) => sheet.addRow(row));
  return new File([await book.xlsx.writeBuffer()], name);
}

describe("Container extra items", () => {
  it.each([
    ["a finalized loading", { status: "FINALIZED" }],
    ["a Manager", { role: "Manager" as const }],
    ["a View Only user", { role: "View Only" as const }],
  ])("is not offered to %s", async (_label, options) => {
    const page = mount(options);
    expect(screen.queryByRole("button", { name: "Add Container Items" })).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", EXTRAS)).toEqual([]);
  });

  it("lists the saved extras and the active articles with their prices", async () => {
    const { page, dialog } = await openDialog();
    expect(within(dialog).getByText("Items added to this container (2)")).toBeInTheDocument();
    expect(within(dialog).getByText("+3 bales • $45.00 / bale")).toBeInTheDocument();
    expect(within(dialog).getByText("+2 bales • Unpriced — edit to set price")).toBeInTheDocument();
    expect(within(dialog).getByTestId("select-container-extra-CR-01")).toHaveTextContent(
      "CR-01Cream Rugs45.00 selling"
    );
    expect(within(dialog).getByTestId("select-container-extra-BL-02")).toHaveTextContent("30.50 agreed");
    expect(within(dialog).getByTestId("select-container-extra-GR-03")).toHaveTextContent("Unpriced");
    expect(within(dialog).queryByText("Retired Mix")).not.toBeInTheDocument();

    await page.user.type(within(dialog).getByTestId("input-container-extra-search"), "linen");
    expect(within(dialog).getAllByTestId(/^select-container-extra-/)).toHaveLength(1);
    await page.user.type(within(dialog).getByTestId("input-container-extra-search"), "zzz");
    expect(within(dialog).getByText("No articles found.")).toBeInTheDocument();
  });

  it("saves a new article at the automatic price, then with a manual one", async () => {
    const { page, dialog } = await openDialog();
    await page.user.click(within(dialog).getByTestId("select-container-extra-BL-02"));
    expect(within(dialog).getByText("bl-02 — Blue Linen")).toBeInTheDocument();
    expect(within(dialog).getByText(/^Agreed price: \$30\.50/)).toBeInTheDocument();
    const price = within(dialog).getByLabelText("Price per bale (optional)");
    expect(price).toHaveAttribute("placeholder", "30.50 auto");
    const qty = within(dialog).getByLabelText("Extra bales");
    await page.user.clear(qty);
    await page.user.type(qty, "4");
    await page.user.click(within(dialog).getByRole("button", { name: "Save to this container" }));
    expect(await screen.findByText("Only this loading's expected items were changed.")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Extra bales")).not.toBeInTheDocument();

    await page.user.click(within(dialog).getByTestId("select-container-extra-CR-01"));
    expect(within(dialog).getByLabelText("Extra bales")).toHaveValue("3");
    expect(within(dialog).getByText(/^No agreed price · Selling price: \$45\.00/)).toBeInTheDocument();
    await page.user.clear(within(dialog).getByLabelText("Price per bale (optional)"));
    await page.user.type(within(dialog).getByLabelText("Price per bale (optional)"), "12.345");
    await page.user.click(within(dialog).getByRole("button", { name: "Save to this container" }));
    await waitFor(() => expect(page.sent("PUT", EXTRAS)).toHaveLength(2));
    expect(page.sent("PUT", EXTRAS)).toEqual([
      { articleCode: "BL-02", quantity: 4 },
      { articleCode: "CR-01", quantity: 3, pricePerBale: "12.345" },
    ]);
  });

  it("blocks a bad price or quantity without sending anything", async () => {
    const { page, dialog } = await openDialog();
    await page.user.click(within(dialog).getByTestId("select-container-extra-GR-03"));
    expect(within(dialog).getByText(/^No agreed or selling price/)).toBeInTheDocument();
    const save = within(dialog).getByRole("button", { name: "Save to this container" });
    // The saved extra brings its 0 price along; cleared, the page warns that nothing prices it.
    expect(within(dialog).getByLabelText("Price per bale (optional)")).toHaveValue("0");
    await page.user.clear(within(dialog).getByLabelText("Price per bale (optional)"));
    expect(within(dialog).getByText(/^No price set\./)).toBeInTheDocument();
    await page.user.type(within(dialog).getByLabelText("Price per bale (optional)"), "1.23456");
    expect(within(dialog).getByText("Enter a valid non-negative price with up to 4 decimals.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    await page.user.clear(within(dialog).getByLabelText("Price per bale (optional)"));
    await page.user.clear(within(dialog).getByLabelText("Extra bales"));
    await page.user.type(within(dialog).getByLabelText("Extra bales"), "0");
    expect(save).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("edits and removes a saved extra, and reports a refused save", async () => {
    const { page, dialog } = await openDialog({
      confirmHost: true,
      api: (api) => api.put(EXTRAS, respond(409, { message: "Loading already verified" })),
    });
    const cream = within(dialog).getByText("CR-01 — Cream Rugs").closest("div.flex") as HTMLElement;
    await page.user.click(within(cream).getByRole("button", { name: "Edit" }));
    expect(within(dialog).getByTestId("input-container-extra-search")).toHaveValue("CR-01");
    expect(within(dialog).getByLabelText("Price per bale (optional)")).toHaveValue("45");
    await page.user.clear(within(dialog).getByLabelText("Extra bales"));
    await page.user.type(within(dialog).getByLabelText("Extra bales"), "5");
    await page.user.click(within(dialog).getByRole("button", { name: "Save to this container" }));
    expect(await screen.findByText("Could not save extra item")).toBeInTheDocument();
    expect(page.sent("PUT", EXTRAS)).toEqual([{ articleCode: "CR-01", quantity: 5, pricePerBale: "45" }]);

    await page.user.click(within(dialog).getByRole("button", { name: "Remove GR-03" }));
    expect(page.api.callsTo("DELETE", `${EXTRAS}/GR-03`)).toHaveLength(0);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Extra item removed from this container")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", `${EXTRAS}/GR-03`)).toHaveLength(1);
  });
});

describe("Container extra items Excel panel", () => {
  it("previews a workbook with resolved prices and imports it", async () => {
    const { page, dialog } = await openDialog({
      api: (api) => api.post(`${EXTRAS}/import`, { imported: 3, unpricedCount: 1 }),
    });
    const file = await workbook([
      ["Article Code", "Qty", "Price Per Bale (optional)"],
      ["cr-01", 2, ""],
      ["BL-02", "1", ""],
      ["", "", ""],
      ["GR-03", 5, "$7.50"],
    ]);
    await page.user.upload(within(dialog).getByLabelText("Select additional items Excel workbook"), file);
    const panel = within(dialog).getByTestId("panel-container-extra-excel");
    expect(await within(panel).findByText("3 articles · 8 bales · 0 unpriced")).toBeInTheDocument();
    expect(within(panel).getByText("Selling · $45.00 / bale")).toBeInTheDocument();
    expect(within(panel).getByText("Agreed · $30.50 / bale")).toBeInTheDocument();
    expect(within(panel).getByText("Manual · $7.50 / bale")).toBeInTheDocument();
    await page.user.type(within(panel).getByLabelText("Price per bale for CR-01"), "40");
    expect(within(panel).getByText("Manual · $40.00 / bale")).toBeInTheDocument();

    await page.user.click(within(panel).getByRole("button", { name: "Import 3 items" }));
    expect(await screen.findByText("3 items imported")).toBeInTheDocument();
    expect(screen.getByText("1 unpriced items saved; add their prices here later.")).toBeInTheDocument();
    expect(page.sent("POST", `${EXTRAS}/import`)).toEqual([
      {
        items: [
          { articleCode: "CR-01", quantity: 2, pricePerBale: "40" },
          { articleCode: "BL-02", quantity: 1 },
          { articleCode: "GR-03", quantity: 5, pricePerBale: "7.50" },
        ],
      },
    ]);
    expect(within(panel).queryByText(/articles ·/)).not.toBeInTheDocument();
  });

  it("flags unknown codes and refused imports, and clears the preview", async () => {
    const { page, dialog } = await openDialog({
      api: (api) => api.post(`${EXTRAS}/import`, respond(400, { message: "Loading is closed" })),
    });
    const panel = within(dialog).getByTestId("panel-container-extra-excel");
    const input = within(panel).getByLabelText("Select additional items Excel workbook");
    await page.user.upload(
      input,
      await workbook([
        ["Code", "Bales"],
        ["ZZ-9", 1],
      ])
    );
    expect(await within(panel).findByText("Unknown article codes: ZZ-9")).toBeInTheDocument();
    expect(within(panel).getByText("1 articles · 1 bales · 1 unpriced")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Import 1 items" })).toBeDisabled();
    await page.user.click(within(panel).getByRole("button", { name: "Clear preview" }));
    expect(within(panel).queryByText(/Unknown article codes/)).not.toBeInTheDocument();

    await page.user.upload(
      input,
      await workbook([
        ["Article Code", "Quantity"],
        ["GR-03", 1],
      ])
    );
    await page.user.click(await within(panel).findByRole("button", { name: "Import 1 items" }));
    expect(await screen.findByText("Import failed; nothing saved")).toBeInTheDocument();
    expect(within(panel).getByRole("alert")).toHaveTextContent("Loading is closed");
    expect(within(panel).getByText("1 articles · 1 bales · 1 unpriced")).toBeInTheDocument();
  });

  it.each([
    [
      "a file that is not .xlsx",
      [
        ["Article Code", "Quantity"],
        ["CR-01", 1],
      ],
      "extras.csv",
      "Choose an .xlsx Excel workbook",
    ],
    [
      "missing columns",
      [
        ["Item", "Count"],
        ["CR-01", 1],
      ],
      "a.xlsx",
      /^Excel must have Article Code and Quantity/,
    ],
    [
      "a fractional quantity",
      [
        ["Code", "Qty"],
        ["CR-01", 1.5],
      ],
      "a.xlsx",
      /^Excel row 2: enter an article code/,
    ],
    [
      "a duplicate article",
      [
        ["Code", "Qty"],
        ["CR-01", 1],
        ["cr-01", 2],
      ],
      "a.xlsx",
      /^Excel row 3: duplicate CR-01/,
    ],
    [
      "a bad price",
      [
        ["Code", "Qty", "Price"],
        ["CR-01", 1, "-3"],
      ],
      "a.xlsx",
      /^Excel row 2: price must be/,
    ],
    ["no rows", [["Code", "Qty"]], "a.xlsx", /^Excel must have Article Code/],
  ])("refuses %s before anything is sent", async (_label, rows, name, message) => {
    const { page, dialog } = await openDialog();
    const panel = within(dialog).getByTestId("panel-container-extra-excel");
    // Sent as a change event: the picker's own filter would otherwise drop the .csv before the page sees it.
    const input = within(panel).getByLabelText("Select additional items Excel workbook");
    fireEvent.change(input, { target: { files: [await workbook(rows, name)] } });
    expect(await within(panel).findByRole("alert")).toHaveTextContent(message);
    expect(page.writes()).toEqual([]);
  });

  it("downloads a template with the import columns", async () => {
    const { page, dialog } = await openDialog();
    await page.user.click(within(dialog).getByRole("button", { name: "Download Template" }));
    await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toBe("container-additional-items-template.xlsx");
    const book = await readFromBuffer(await blob.arrayBuffer());
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(["Additional Items", "Instructions"]);
    expect(book.getWorksheet("Additional Items")?.getRow(1).values).toEqual([
      undefined,
      "Article Code",
      "Quantity",
      "Price Per Bale (optional)",
    ]);
  });
});
