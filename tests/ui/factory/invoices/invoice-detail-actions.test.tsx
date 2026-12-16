/**
 * Factory invoice detail actions: line price edits, repricing, proforma prices,
 * bale removal / exchange and exports each send one exact request (or file).
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { serveFile } from "./factoryTestKit";
import { chooseAction, invoice, openDetail } from "./invoiceDetailPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const ORDER = "/api/factory/customer-orders/77";

describe("Factory invoice detail actions", () => {
  it("reprices one article from its price cell", async () => {
    const page = openDetail({ api: (api) => api.patch(`${ORDER}/bales/reprice-article`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-edit-price-0"));
    const input = screen.getByTestId("input-price-0");
    expect(input).toHaveValue("60");
    await page.user.clear(input);
    await page.user.type(input, "65.5{Enter}");
    expect(await screen.findByText("Price updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "PATCH", path: `${ORDER}/bales/reprice-article`, body: { articleCode: "BAL-A", pricePerBale: 65.5 } },
    ]);
  });

  it("reprices only the selected article while the order is still loading", async () => {
    const order = invoice({ status: "LOADING", invoiceNumber: undefined });
    const page = openDetail({
      order,
      api: (api) => api.patch(`${ORDER}/bales/reprice-article`, { repriced: 2, skippedPosted: 0 }),
    });

    const row = await screen.findByRole("row", { name: /BAL-A Alpha Bale/ });
    await page.user.click(within(row).getByTestId("button-edit-price-0"));
    const input = within(row).getByTestId("input-price-0");
    await page.user.clear(input);
    await page.user.type(input, "70{Enter}");

    expect(await screen.findByText("Price updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "PATCH", path: `${ORDER}/bales/reprice-article`, body: { articleCode: "BAL-A", pricePerBale: 70 } },
    ]);
  });

  it("refuses an empty price and cancels with Escape without sending anything", async () => {
    const page = openDetail();
    await page.user.click(await screen.findByTestId("button-edit-price-0"));
    await page.user.clear(screen.getByTestId("input-price-0"));
    await page.user.keyboard("{Enter}");
    expect(await screen.findByText("Invalid price")).toBeInTheDocument();
    expect(screen.queryByTestId("input-price-0")).toBeNull();

    // Escape inside the price input cancels; it must not blur the input into a save.
    await page.user.click(screen.getByTestId("button-edit-price-1"));
    await page.user.click(screen.getByTestId("input-price-1"));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("input-price-1")).toBeNull());
    expect(screen.getByTestId("button-edit-price-1")).toHaveTextContent("43.3333");
    expect(page.path()).toBe("/factory/sales/invoices/77");
    expect(page.writes()).toEqual([]);
  });

  it("applies selling and production prices", async () => {
    const page = openDetail({
      api: (api) => api.post(`${ORDER}/reprice`, { repriced: 0 }).post(`${ORDER}/reprice-production`, { repriced: 4 }),
    });
    await chooseAction(page, "button-apply-prices");
    expect(await screen.findByText("Prices already current")).toBeInTheDocument();
    await chooseAction(page, "button-apply-production-prices");
    expect(await screen.findByText("Updated 4 bale(s) to production prices.")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/reprice`, body: undefined },
      { method: "POST", path: `${ORDER}/reprice-production`, body: undefined },
    ]);
  });

  it("opens the dispatch workflow when already-posted trips block selling-price updates", async () => {
    const page = openDetail({
      api: (api) =>
        api.post(
          `${ORDER}/reprice`,
          respond(409, {
            code: "POSTED_DISPATCH_LOCK",
            message: "This loading has financially posted trips.",
          })
        ),
    });
    await chooseAction(page, "button-apply-prices");
    expect(await screen.findByText("Trip accounting already posted")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Open dispatch" }));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/77");
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDER}/reprice`, body: undefined }]);
  });

  it("explains a refused reprice", async () => {
    const page = openDetail({ api: (api) => api.post(`${ORDER}/reprice`, respond(400, { message: "Period locked" })) });
    await chooseAction(page, "button-apply-prices");
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(screen.getByText("Period locked")).toBeInTheDocument();
  });

  it("applies a chosen proforma's prices after previewing them", async () => {
    const page = openDetail({
      api: (api) =>
        api
          .get("/api/factory/customer-proformas", [{ id: 12, name: "PF-12", lineCount: 2 }])
          .get("/api/factory/customer-proformas/12", {
            id: 12,
            name: "PF-12",
            lineCount: 2,
            lines: [
              { articleCode: "BAL-A", pricePerBale: "62" },
              { articleCode: "BAL-B", pricePerBale: "44" },
            ],
          })
          .post(`${ORDER}/apply-proforma-prices`, { repriced: 5 }),
    });
    await chooseAction(page, "button-apply-proforma-prices");
    const dialog = await screen.findByRole("dialog", { name: "Apply Proforma Prices" });
    expect(within(dialog).getByTestId("button-confirm-proforma")).toBeDisabled();
    await page.user.click(await within(dialog).findByTestId("select-proforma"));
    await page.user.click(await screen.findByRole("option", { name: "PF-12 (2 lines)" }));
    expect(await within(dialog).findByText("BAL-A")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-confirm-proforma"));
    expect(await screen.findByText("Proforma prices applied")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/apply-proforma-prices`, body: { proformaId: 12 } },
    ]);
  });

  it("lists an article's bale references and removes one back to stock", async () => {
    const page = openDetail({ api: (api) => api.delete(`${ORDER}/bales/:id`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-bale-refs-0"));
    const refs = await screen.findByRole("dialog", { name: "Alpha Bale(BAL-A)" });
    expect(refs).toHaveTextContent("2 bales loaded");
    const chips = within(refs)
      .getAllByTestId(/^bale-ref-/)
      .map((chip) => chip.textContent);
    expect(chips).toEqual(["R-100", "R-200"]);
    await page.user.click(within(refs).getByTestId("button-remove-bale-502"));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Bale R-100 will be removed from this invoice and returned to stock.");
    await page.user.click(within(confirm).getByTestId("button-confirm-remove-bale"));
    expect(await screen.findByText("Bale returned to stock.")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: `${ORDER}/bales/502`, body: undefined }]);
  });

  it("exchanges a bale for another reference", async () => {
    const page = openDetail({ api: (api) => api.post(`${ORDER}/bales/exchange`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-bale-refs-0"));
    await page.user.click(await screen.findByTestId("button-exchange-bale-501"));
    const dialog = await screen.findByRole("dialog", { name: "Exchange Bale" });
    expect(within(dialog).getByTestId("button-confirm-exchange")).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("input-exchange-bale-ref"), " R-300 ");
    await page.user.click(within(dialog).getByTestId("button-confirm-exchange"));
    expect(await screen.findByText("Bale exchanged")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/bales/exchange`, body: { orderBaleId: 501, newBaleReference: "R-300" } },
    ]);
  });

  it("keeps the exchange open with the reason when the replacement is not in stock", async () => {
    const page = openDetail({
      api: (api) => api.post(`${ORDER}/bales/exchange`, respond(400, { message: "Bale R-999 is sold" })),
    });
    await page.user.click(await screen.findByTestId("button-bale-refs-0"));
    await page.user.click(await screen.findByTestId("button-exchange-bale-501"));
    await page.user.type(await screen.findByTestId("input-exchange-bale-ref"), "R-999{Enter}");
    expect(await screen.findByText("Exchange failed")).toBeInTheDocument();
    expect(screen.getByTestId("input-exchange-bale-ref")).toHaveValue("R-999");
  });

  it("says when an article has no bale references", async () => {
    const page = openDetail();
    await page.user.click(await screen.findByTestId("button-bale-refs-1"));
    expect(await screen.findByText("No bale references found for this item.")).toBeInTheDocument();
  });

  it("explains a refused revert", async () => {
    const page = openDetail({
      api: (api) => api.post(`${ORDER}/unfinalize`, respond(400, { message: "Payment recorded" })),
    });
    await chooseAction(page, "button-unfinalize");
    await page.user.click(await screen.findByTestId("button-confirm-unfinalize"));
    expect(await screen.findByText("Cannot revert")).toBeInTheDocument();
    expect(page.sent("POST", `${ORDER}/unfinalize`)).toHaveLength(1);
  });

  it("downloads the invoice PDF and the Arabic bilingual PDF", async () => {
    const page = openDetail();
    serveFile(page.api, `${ORDER}/export-pdf`, "%PDF-1.7 en", "application/pdf");
    serveFile(page.api, `${ORDER}/export-pdf?lang=ar`, "%PDF-1.7 ar", "application/pdf");
    await chooseAction(page, "button-export-pdf");
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloads.downloadBlob.mock.calls[0][1]).toMatch(/^invoice_\d{4}-\d{2}-\d{2}\.pdf$/);

    await page.user.click(screen.getByTestId("button-bilingual-document-actions"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export PDF (فاتورة عربية)" }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(2));
    const [blob, name] = downloads.downloadBlob.mock.calls[1];
    expect(name).toMatch(/^invoice-77-ar_\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(await (blob as Blob).text()).toBe("%PDF-1.7 ar");
  });

  it("reports failed exports", async () => {
    const page = openDetail({
      api: (api) =>
        api
          .get(`${ORDER}/loading-status-export`, respond(500, { message: "Export down" }))
          .get(`${ORDER}/export-excel`, respond(500, { message: "Excel down" })),
    });
    await chooseAction(page, "button-export-loading-status");
    expect(await screen.findByText("Export down")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-bilingual-document-actions"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel (English)" }));
    expect(await screen.findByText("Excel down")).toBeInTheDocument();
    expect(downloads.downloadBlob).not.toHaveBeenCalled();
  });
});
