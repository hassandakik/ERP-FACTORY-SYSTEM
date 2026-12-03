/**
 * Supplier import history: receipts listed page by page with their payable,
 * filtered by sack, opened in detail, and reprinted from the server-confirmed
 * received quantities only when the receipt still reconciles.
 */
import { screen, waitFor, within } from "@testing-library/react";
import type {
  RetailSupplierPurchaseDetail,
  RetailSupplierPurchaseHistoryEntry,
} from "@/pages/retail/RetailSupplierImportHistory";
import { respond } from "../pageHarness";
import type { RenderedPage } from "../pageHarness";
import { openImport } from "./retail-import-page";

const HISTORY = "/api/retail/supplier-import/history";

const entry: RetailSupplierPurchaseHistoryEntry = {
  operationId: 31,
  invoiceReference: "AUTO-x",
  sackCode: "SACK-ID-000031",
  sackReference: "Blue sack",
  deliveryReference: null,
  partialReceipt: false,
  invoiceDate: "2026-11-27",
  supplierId: 12,
  supplierName: "Atlas Fashion SARL",
  locationId: 4,
  locationName: "Downtown Store",
  currency: "USD",
  purchaseTotal: "1250.500000",
  baseTotal: "1250.50",
  voucherId: 901,
  variantCount: 2,
  unitsReceived: 1200,
  invoiceFileId: 5,
  createdAt: "2026-11-27T10:00:00Z",
  createdBy: "tester",
};

const detail: RetailSupplierPurchaseDetail = {
  ...entry,
  partialReceipt: true,
  deliveryReference: "DEL-2",
  exchangeRate: "1",
  items: [
    {
      rowNumber: 2,
      variantId: 50,
      barcode: "ZR-0001",
      quantity: 3,
      currentStockUnits: 11,
      name: "Shirt",
      brand: "Zara",
      color: "Blue",
      size: "M",
      unitCost: "7.50",
      sellingPrice: "20.00",
    },
    { rowNumber: 3, variantId: 51, barcode: "2000000000015", quantity: 2 },
  ],
  totalUnits: 5,
  movementsMatch: true,
  barcodesMatch: true,
  reprintAllowed: true,
  invoiceFile: {
    id: 5,
    fileName: "inv.pdf",
    fileType: "application/pdf",
    fileSize: 10,
    downloadUrl: "/api/files/5/download",
  },
};

async function openHistory(page: RenderedPage) {
  await page.user.click(await screen.findByRole("button", { name: "Import history" }));
  return await screen.findByRole("dialog", { name: "Sacks & supplier stock receipts" });
}

function historyQueries(page: RenderedPage) {
  return page.api.callsTo("GET", HISTORY).map((call) => Object.fromEntries(call.query));
}

describe("Retail supplier import — history", () => {
  it("lists receipts with units and payable, and pages through them", async () => {
    const page = openImport({
      api: (api) =>
        api.get(HISTORY, ({ query }) =>
          query.get("offset") === "0" ? { rows: [entry], nextOffset: 25 } : { rows: [], nextOffset: null }
        ),
    });
    const dialog = await openHistory(page);
    const row = await within(dialog).findByRole("row", { name: /Atlas Fashion SARL/ });
    expect(row).toHaveTextContent("27/11/2026SACK-ID-000031Blue sackAtlas Fashion SARLDowntown Store1,200$1,250.5View");
    expect(within(dialog).getByText("Showing 1–1 of matching records (more available)")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Previous" })).toBeDisabled();

    await page.user.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(await within(dialog).findByText("No supplier imports match this search.")).toBeInTheDocument();
    expect(within(dialog).getByText("Showing 0–25 of matching records")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Previous" }));
    await within(dialog).findByRole("row", { name: /Atlas Fashion SARL/ });
    expect(historyQueries(page)).toEqual([
      { limit: "25", offset: "0", query: "" },
      { limit: "25", offset: "25", query: "" },
    ]);
  });

  it("filters by sack reference and searches by text", async () => {
    const page = openImport({ api: (api) => api.get(HISTORY, { rows: [entry], nextOffset: null }) });
    const dialog = await openHistory(page);
    await within(dialog).findByRole("row", { name: /Atlas Fashion SARL/ });
    await page.user.type(within(dialog).getByLabelText("Filter by sack reference"), "  SACK-001 ");
    await page.user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(historyQueries(page)).toHaveLength(2));
    expect(historyQueries(page)[1]).toEqual({ limit: "25", offset: "0", query: "", sack: "SACK-001" });

    await page.user.type(within(dialog).getByPlaceholderText("Find sack code, sack reference or invoice"), "Blue");
    await waitFor(() =>
      expect(historyQueries(page).at(-1)).toEqual({ limit: "25", offset: "0", query: "Blue", sack: "SACK-001" })
    );
    await page.user.click(within(dialog).getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(historyQueries(page).at(-1)).toEqual({ limit: "25", offset: "0", query: "Blue" }));
  });

  it("refuses a received-from date after the received-to date", async () => {
    const page = openImport({ api: (api) => api.get(HISTORY, { rows: [entry], nextOffset: null }) });
    const dialog = await openHistory(page);
    await within(dialog).findByRole("row", { name: /Atlas Fashion SARL/ });
    const pickDay = async (label: string, day: number) => {
      await page.user.click(within(dialog).getByRole("button", { name: label }));
      const picker = await screen.findByRole("dialog", { name: label });
      await page.user.click(within(picker).getByRole("button", { name: new RegExp(` ${day}(st|nd|rd|th)?, \\d{4}`) }));
    };
    await pickDay("Received from", 20);
    await pickDay("Received to", 10);
    expect(within(dialog).getByText("Received from must be on or before Received to.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(historyQueries(page)).toHaveLength(1);
  });

  it("opens a receipt and reprints its received quantities", async () => {
    const page = openImport({
      api: (api) => api.get(HISTORY, { rows: [entry], nextOffset: null }).get(`${HISTORY}/:id`, detail),
    });
    const dialog = await openHistory(page);
    await page.user.click(await within(dialog).findByRole("button", { name: "View" }));
    expect(await within(dialog).findByRole("heading", { name: "SACK-ID-000031 · Blue sack" })).toBeInTheDocument();
    expect(
      within(dialog).getByText("27/11/2026 · Atlas Fashion SARL · Downtown Store · $1,250.5 (base 1250.50)")
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Partial delivery reference: DEL-2")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Invoice attachment" })).toHaveAttribute(
      "href",
      "/api/files/5/download"
    );
    const items = within(dialog)
      .getAllByRole("row")
      .filter((row) => /ZR-0001|2000000000015/.test(row.textContent ?? ""));
    expect(items.map((row) => row.textContent)).toEqual([
      "2Zara · ShirtBlue / MZR-0001311USD 7.5020.00",
      "3 · Variant #51 / 20000000000152—USD ——",
    ]);
    expect(page.api.callsTo("GET", `${HISTORY}/:id`)[0].path).toBe(`${HISTORY}/31`);

    await page.user.click(within(dialog).getByRole("button", { name: "Print sack labels" }));
    const labels = await screen.findByRole("dialog", { name: "Print received stock labels" });
    expect(labels).toHaveTextContent("Zara · Shirt · Blue / M");
    expect(labels).toHaveTextContent("Other / No Brand · 2000000000015 · Default / One Size");
    expect(screen.queryByRole("dialog", { name: "Sacks & supplier stock receipts" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("blocks reprinting a receipt whose movements or barcodes no longer match", async () => {
    const page = openImport({
      api: (api) =>
        api
          .get(HISTORY, { rows: [{ ...entry, sackCode: null, sackReference: null }], nextOffset: null })
          .get(`${HISTORY}/:id`, {
            ...detail,
            sackCode: null,
            sackReference: null,
            invoiceFile: null,
            partialReceipt: false,
            movementsMatch: false,
            barcodesMatch: false,
            reprintAllowed: false,
          }),
    });
    const dialog = await openHistory(page);
    expect(await within(dialog).findByText("Not recorded")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "View" }));
    expect(await within(dialog).findByRole("heading", { name: "Receipt #31" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Stock movements do not reconcile with this receipt/)).toBeInTheDocument();
    expect(within(dialog).getByText(/variant barcodes have changed since this receipt/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Reprint received labels" })).toBeDisabled();
    expect(within(dialog).queryByRole("link", { name: "Invoice attachment" })).toBeNull();
  });

  it("says when the history or a receipt cannot be loaded", async () => {
    const page = openImport({
      api: (api) =>
        api.get(HISTORY, respond(500, { message: "down" })).get(`${HISTORY}/:id`, respond(500, { message: "down" })),
    });
    const dialog = await openHistory(page);
    expect(
      await within(dialog).findByText("Import history could not be loaded. No purchase data was changed.")
    ).toBeInTheDocument();

    page.api.get(HISTORY, { rows: [entry], nextOffset: null });
    await page.user.click(within(dialog).getByRole("button", { name: "Refresh" }));
    await page.user.click(await within(dialog).findByRole("button", { name: "View" }));
    expect(await within(dialog).findByText("Receipt details could not be loaded.")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Close history" }));
    expect(await screen.findByRole("dialog", { name: /Supplier Stock Import/ })).toBeInTheDocument();
  });
});
