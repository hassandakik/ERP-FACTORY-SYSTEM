/**
 * Supplier stock import: a real CSV becomes preview rows with unit and cost
 * totals, the catalog is checked with the parsed lines, and confirming posts
 * the exact purchase under the dialog's idempotency key.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { PURCHASE, acceptConfirmation, confirmButton, openImport, readyImport } from "./retail-import-page";

describe("Retail supplier import — preview and confirm", () => {
  it("previews the spreadsheet lines with their unit and cost totals and checks the catalog", async () => {
    const page = openImport();
    await readyImport(page);

    expect(screen.getByText("2 lines")).toBeInTheDocument();
    expect(screen.getByText("2 valid")).toBeInTheDocument();
    expect(screen.getByText("5 valid units")).toBeInTheDocument();
    expect(screen.getByText("USD 37.50 estimated cost (valid lines)")).toBeInTheDocument();
    expect(
      screen.getByText("Catalog: 1 new styles · 0 new variants · 1 existing variants · 0 conflicts")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Barcodes: 1 existing retained · 0 supplier codes kept · 1 to generate on/)
    ).toBeInTheDocument();
    expect(screen.getByText("sack.csv")).toHaveAttribute("role", "status");
    expect(screen.getByText("2 row(s) checked. No stock or ledger changes were made.")).toBeInTheDocument();

    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "2Zara Shirts Blue MZaraShirtsBlue / M37.5020.00ZR-0001Existing · unchangedExisting variant — restock",
      "3Dresses Default SOther / No BrandDressesDefault / S27.5035.00Generate at confirmationNew EAN-13 (not reserved)New productBrand Other / No Brand will be used",
    ]);
    expect(page.sent("POST", "/api/retail/supplier-import/catalog-preview")).toEqual([
      {
        rows: [
          {
            rowNumber: 2,
            name: "Zara Shirts Blue M",
            brand: "Zara",
            category: "Shirts",
            size: "M",
            color: "Blue",
            sku: "",
            barcode: "ZR-0001",
          },
          {
            rowNumber: 3,
            name: "Dresses Default S",
            brand: "Other / No Brand",
            category: "Dresses",
            size: "S",
            color: "Default",
            sku: "",
            barcode: "",
          },
        ],
      },
    ]);
    expect(screen.getByText(/Supplier: Atlas Fashion SARL · Location: Downtown Store · Date:/)).toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it("posts the purchase once confirmed, with the dialog's idempotency key and every line", async () => {
    const page = openImport({ api: (api) => api.post("/api/retail/supplier-import/confirm", PURCHASE) });
    await readyImport(page);
    await page.user.type(screen.getByLabelText("Sack reference (optional)"), "Blue sack");
    await page.user.click(confirmButton());
    const confirm = await screen.findByRole("alertdialog", { name: "Receive these items from the supplier?" });
    expect(confirm).toHaveTextContent("This posts the inventory and supplier credit voucher.");
    expect(confirm).toHaveTextContent("Items5");
    expect(confirm).toHaveTextContent("SupplierAtlas Fashion SARL");
    await acceptConfirmation(page);

    await waitFor(() => expect(page.sent("POST", "/api/retail/supplier-import/confirm")).toHaveLength(1));
    const [body] = page.sent("POST", "/api/retail/supplier-import/confirm") as Array<{ idempotencyKey: string }>;
    expect(body.idempotencyKey).toMatch(/^retail-supplier-[0-9a-f-]{36}$/);
    expect(body).toEqual({
      idempotencyKey: body.idempotencyKey,
      supplierId: 12,
      locationId: 4,
      invoiceReference: `AUTO-${body.idempotencyKey}`,
      sackReference: "Blue sack",
      invoiceDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      currency: "USD",
      partialReceipt: false,
      deliveryReference: "",
      invoiceFileId: null,
      exchangeRate: "1",
      lines: [
        {
          rowNumber: 2,
          name: "Zara Shirts Blue M",
          category: "Shirts",
          brand: "Zara",
          color: "Blue",
          size: "M",
          quantity: 3,
          costPrice: 7.5,
          sellingPrice: 20,
          barcode: "ZR-0001",
          sku: "",
          description: "",
          imageUrls: [],
        },
        {
          rowNumber: 3,
          name: "Dresses Default S",
          category: "Dresses",
          brand: "Other / No Brand",
          color: "Default",
          size: "S",
          quantity: 2,
          costPrice: 7.5,
          sellingPrice: 35,
          barcode: "",
          sku: "",
          description: "",
          imageUrls: [],
        },
      ],
    });

    const labels = await screen.findByRole("dialog", { name: "Print received stock labels" });
    expect(labels).toHaveTextContent("ZR-0001");
    await page.user.keyboard("{Escape}");
    expect(await screen.findByText(/Purchase successfully recorded\./)).toBeInTheDocument();
    expect(screen.getByText("SACK-ID-000031 · Blue sack")).toBeInTheDocument();
    expect(screen.getByText(/Voucher #901 · 2 variants · USD 37.50 credited/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Purchase recorded" })).toBeDisabled();
  });

  it("converts a foreign-currency rate to the base-per-unit rate the server expects", async () => {
    const page = openImport({
      api: (api) => api.post("/api/retail/supplier-import/confirm", { ...PURCHASE, currency: "EUR" }),
    });
    await readyImport(page);
    await page.user.click(screen.getByRole("combobox", { name: "Invoice currency" }));
    await page.user.click(await screen.findByRole("option", { name: "EUR" }));
    expect(screen.getByText("A positive exchange rate is required.")).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    await page.user.type(screen.getByLabelText("Historical exchange rate *"), "0.8");
    expect(screen.queryByText("A positive exchange rate is required.")).toBeNull();
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    await waitFor(() => expect(page.sent("POST", "/api/retail/supplier-import/confirm")).toHaveLength(1));
    expect(page.sent("POST", "/api/retail/supplier-import/confirm")[0]).toMatchObject({
      currency: "EUR",
      exchangeRate: "1.2500000000",
    });
  });

  it("sends nothing when the confirmation is cancelled", async () => {
    const page = openImport();
    await readyImport(page);
    await page.user.click(confirmButton());
    const confirm = await screen.findByRole("alertdialog");
    await page.user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(page.writes().filter((call) => call.path !== "/api/retail/supplier-import/catalog-preview")).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the spreadsheet for retry when posting fails and finds the receipt was not committed", async () => {
    const page = openImport({
      api: (api) =>
        api
          .post("/api/retail/supplier-import/confirm", respond(409, { message: "Supplier period is locked" }))
          .get("/api/retail/supplier-import/requests/:key", respond(404, { message: "not found" })),
    });
    await readyImport(page);
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Supplier import needs attention");
    expect(alert).toHaveTextContent("Supplier period is locked");
    expect(screen.getByText("2 lines")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Check whether receipt was posted" }));
    expect(await screen.findAllByText("No committed receipt found")).not.toHaveLength(0);
    const key = (page.sent("POST", "/api/retail/supplier-import/confirm")[0] as { idempotencyKey: string })
      .idempotencyKey;
    expect(page.api.callsTo("GET", "/api/retail/supplier-import/requests/:key")[0].path).toBe(
      `/api/retail/supplier-import/requests/${key}`
    );
  });

  it("recovers a receipt that was committed before the response was lost", async () => {
    const page = openImport({
      api: (api) =>
        api
          .post("/api/retail/supplier-import/confirm", respond(502, { message: "Bad gateway" }))
          .get("/api/retail/supplier-import/requests/:key", {
            ...PURCHASE,
            movementsMatch: false,
            barcodesMatch: true,
          }),
    });
    await readyImport(page);
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    await screen.findByText("Supplier import needs attention");
    await page.user.click(screen.getByRole("button", { name: "Check whether receipt was posted" }));
    expect(await screen.findByText("Posted receipt needs reconciliation")).toBeInTheDocument();
    expect(screen.getByText(/receipt identity or stock movements need review/)).toBeInTheDocument();
    expect(screen.getByText(/Voucher #901 · 2 variants · USD 37.50 credited/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Print sack labels" })).toBeNull();
  });
});
