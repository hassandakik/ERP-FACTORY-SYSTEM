/**
 * POS Import (client/src/pages/pos/POSImport.tsx): upload a sales sheet, let the
 * server parse and validate it against a location's stock, then import it as a
 * cash or credit sale.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import POSImport from "@/pages/pos/POSImport";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const SHOP = { id: 7, name: "Market Shop" };
const CASH = { id: 31, code: "1000", name: "Shop Cash", accountType: "Cash" };
const PARSED = {
  items: [
    { barcode: "111", quantity: 2, rate: 30 },
    { barcode: "222", quantity: 1, rate: 55.5 },
  ],
  totalValue: 115.5,
};
const VALID = {
  errors: [],
  warnings: [],
  validatedItems: [
    {
      barcode: "111",
      quantity: 2,
      rate: 30,
      stockItemId: 1,
      stockItemName: "Rice 25kg",
      stockItemUom: "BAG",
      remainingStock: 38,
    },
    { barcode: "222", quantity: 1, rate: 55.5, stockItemId: 2, stockItemName: "Sugar 50kg", remainingStock: 11 },
  ],
};

function openImport(options: RenderPageOptions = {}) {
  return renderPage(<POSImport />, {
    ...options,
    api: (api) => {
      api.get("/api/locations", [SHOP]);
      api.get("/api/ledger-accounts", [CASH, { id: 61, code: "CU1", name: "Ahmed Traders", accountType: "Asset" }]);
      api.get("/api/customers/for-pos", [{ id: 61, legalName: "Ahmed Traders" }]);
      api.post("/api/pos-import/parse", PARSED);
      api.post("/api/pos-import/validate", VALID);
      options.api?.(api);
    },
  });
}

const sheet = () => new File(["barcode,quantity,rate"], "sales.xlsx");

async function uploadAndParse(page: RenderedPage) {
  await page.user.upload(screen.getByLabelText("Excel File"), sheet());
  await page.user.click(screen.getByTestId("button-parse"));
  return screen.findByText("Preview (2 items)");
}

async function chooseTargets(page: RenderedPage) {
  await page.user.click(screen.getByRole("combobox", { name: "Location" }));
  await page.user.click(await screen.findByRole("option", { name: SHOP.name }));
  await page.user.click(screen.getByTestId("select-cash-account"));
  await page.user.click(await screen.findByRole("option", { name: CASH.name }));
}

describe("POS import", () => {
  it("starts with nothing to parse, validate or import", async () => {
    openImport();
    expect(screen.getByRole("heading", { name: "POS Import" })).toBeInTheDocument();
    expect(screen.getByTestId("button-parse")).toBeDisabled();
    expect(screen.getByTestId("button-validate")).toBeDisabled();
    expect(screen.getByTestId("button-import")).toBeDisabled();
  });

  it("parses the sheet and totals each line as quantity × rate", async () => {
    const page = openImport();
    const preview = await uploadAndParse(page);
    expect(page.api.callsTo("POST", "/api/pos-import/parse")[0].body).toBeInstanceOf(FormData);
    expect(preview.parentElement).toHaveTextContent("Total Sales Value: $115.5");
    const rows = screen.getAllByRole("row");
    // Line totals: 2 × 30 and 1 × 55.50.
    const lineTotal = (row: HTMLElement) => within(row).getAllByRole("cell")[4];
    expect(lineTotal(rows[1])).toHaveTextContent("$60");
    expect(lineTotal(rows[2])).toHaveTextContent("$55.5");
    expect(within(rows[1]).getByText("Not validated")).toBeInTheDocument();
  });

  it("reports a sheet the server cannot parse", async () => {
    const page = openImport({
      api: (api) => api.post("/api/pos-import/parse", respond(400, { message: "Missing Barcode column" })),
    });
    await page.user.upload(screen.getByLabelText("Excel File"), sheet());
    await page.user.click(screen.getByTestId("button-parse"));
    expect(await screen.findByText("Parse error")).toBeInTheDocument();
    expect(screen.getByText("Missing Barcode column")).toBeInTheDocument();
  });

  it("validates against the chosen location and shows stock left after the sale", async () => {
    const page = openImport();
    await uploadAndParse(page);
    await chooseTargets(page);
    await page.user.click(screen.getByTestId("button-validate"));
    expect(await screen.findByText("Validation passed")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos-import/validate")[0]).toEqual({
      locationId: SHOP.id,
      saleDate: (screen.getByLabelText("Sale Date") as HTMLInputElement).value,
      items: PARSED.items,
    });
    expect(screen.getByText("Rice 25kg")).toBeInTheDocument();
    expect(screen.getAllByTestId("pos-import-remaining-stock")[0]).toHaveTextContent("38 BAG remaining");
  });

  it("lists validation errors and keeps Import disabled", async () => {
    const page = openImport({
      api: (api) =>
        api.post("/api/pos-import/validate", {
          errors: ["Row 2: barcode 222 not found"],
          warnings: [],
          validatedItems: [VALID.validatedItems[0], { barcode: "222", quantity: 1, rate: 55.5, error: "Not found" }],
        }),
    });
    await uploadAndParse(page);
    await chooseTargets(page);
    await page.user.click(screen.getByTestId("button-validate"));
    expect(await screen.findByText("Validation Errors")).toBeInTheDocument();
    expect(screen.getByText("Row 2: barcode 222 not found")).toBeInTheDocument();
    expect(screen.getByTestId("button-import")).toBeDisabled();
    expect(page.sent("POST", "/api/pos-import/import")).toEqual([]);
  });

  it("imports the validated cash sale with the exact request", async () => {
    const page = openImport({
      api: (api) =>
        api.post("/api/pos-import/import", { itemsCount: 2, totalSales: "115.50", voucher: { currency: "USD" } }),
    });
    await uploadAndParse(page);
    await chooseTargets(page);
    await page.user.click(screen.getByTestId("button-validate"));
    await screen.findByText("Validation passed");
    await page.user.click(screen.getByTestId("button-import"));

    await waitFor(() => expect(page.sent("POST", "/api/pos-import/import")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos-import/import")[0]).toEqual({
      locationId: SHOP.id,
      cashAccountId: CASH.id,
      saleDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      currency: "USD",
      items: VALID.validatedItems,
      importBatchId: expect.stringMatching(/^pos-import-batch:/),
      clientRequestId: expect.stringMatching(/^pos-import-request:/),
    });
    expect(await screen.findByRole("alertdialog", { name: "Import Successful" })).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-skip-print"));
    expect(page.path()).toBe("/vouchers");
  });

  it("asks before importing a sale that leaves stock short", async () => {
    const page = openImport({
      api: (api) => {
        api.post("/api/pos-import/validate", { ...VALID, warnings: ["Sugar 50kg will go negative (-2)"] });
        api.post("/api/pos-import/import", { itemsCount: 2, totalSales: "115.50" });
      },
    });
    await uploadAndParse(page);
    await chooseTargets(page);
    await page.user.click(screen.getByTestId("button-validate"));
    await screen.findByText("Validation passed");
    await page.user.click(screen.getByTestId("button-import"));
    const dialog = await screen.findByRole("alertdialog", { name: "Inventory Warnings" });
    expect(within(dialog).getByText("Sugar 50kg will go negative (-2)")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-cancel-import"));
    expect(page.sent("POST", "/api/pos-import/import")).toEqual([]);
    await page.user.click(screen.getByTestId("button-import"));
    await page.user.click(await screen.findByTestId("button-confirm-import"));
    await waitFor(() => expect(page.sent("POST", "/api/pos-import/import")).toHaveLength(1));
  });

  it("imports a credit sale to the chosen customer", async () => {
    const page = openImport({
      api: (api) =>
        api.post("/api/credit-sales-import/import", {
          itemsCount: 2,
          totalSales: "115.50",
          customerName: "Ahmed Traders",
        }),
    });
    await page.user.click(screen.getByRole("switch", { name: "Credit Sale" }));
    expect(screen.getByRole("heading", { name: "Credit Sales Import" })).toBeInTheDocument();
    await uploadAndParse(page);
    await page.user.click(screen.getByRole("combobox", { name: "Location" }));
    await page.user.click(await screen.findByRole("option", { name: SHOP.name }));
    await page.user.click(screen.getByRole("combobox", { name: "Customer" }));
    await page.user.click(await screen.findByRole("option", { name: "Ahmed Traders" }));
    await page.user.click(screen.getByTestId("button-validate"));
    await screen.findByText("Validation passed");
    await page.user.click(screen.getByTestId("button-import"));
    await waitFor(() => expect(page.sent("POST", "/api/credit-sales-import/import")).toHaveLength(1));
    expect(page.sent("POST", "/api/credit-sales-import/import")[0]).toMatchObject({
      locationId: SHOP.id,
      customerId: 61,
      currency: "USD",
    });
    expect(page.sent("POST", "/api/pos-import/import")).toEqual([]);
    expect(await screen.findByText("Credit Sale Import successful")).toBeInTheDocument();
  });

  it("reports a refused import and stays on the page", async () => {
    const page = openImport({
      api: (api) => api.post("/api/pos-import/import", respond(409, { message: "Period is closed" })),
    });
    await uploadAndParse(page);
    await chooseTargets(page);
    await page.user.click(screen.getByTestId("button-validate"));
    await screen.findByText("Validation passed");
    await page.user.click(screen.getByTestId("button-import"));
    expect(await screen.findByText("Import error")).toBeInTheDocument();
    expect(screen.getByText("Period is closed")).toBeInTheDocument();
    expect(page.path()).toBe("/");
  });

  it("keeps a Create Only role from sending the import validation", async () => {
    const page = openImport({ role: "Create Only" });
    await uploadAndParse(page);
    await chooseTargets(page);
    await page.user.click(screen.getByTestId("button-validate"));
    expect(await screen.findByText("Validation error")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos-import/validate")).toEqual([]);
  });
});
