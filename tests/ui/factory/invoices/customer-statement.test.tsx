/**
 * Factory customer statement: balance cards, the running Dr / Cr balance per
 * row, filter totals, notes (exact requests; read-only roles cannot edit) and
 * the PDF / Excel exports with only the file writer mocked.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { serveFile } from "./factoryTestKit";
import { STATEMENT_URL, openStatement, statement } from "./statementPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

beforeEach(() => downloads.downloadBlob.mockReset());

const cells = (id: number | string) =>
  within(screen.getByTestId(`row-balance-${id}`))
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim());

describe("Factory customer statement", () => {
  it("shows the balance cards and every row's running balance and side", async () => {
    openStatement();
    expect(await screen.findByTestId("text-current-balance")).toHaveTextContent("$1,000.50");
    expect(screen.getByTestId("badge-balance-side")).toHaveTextContent("Dr");
    expect(screen.getByTestId("text-total-invoices")).toHaveTextContent("2");
    expect(screen.queryByTestId("text-opening-balance")).toBeNull();
    expect(screen.getByTestId("badge-customer-status")).toHaveTextContent("Active");
    expect(screen.getByTestId("text-customer-phone")).toHaveTextContent("+260 977 111");

    expect(cells(1).slice(0, 10)).toEqual([
      "01/07/2026",
      "INVOICE",
      "MSCU1234567",
      "Lubumbashi",
      "240",
      "10,800.5",
      "$12,000.50",
      "-",
      "$12,000.50",
      "Dr",
    ]);
    expect(cells(2).slice(6, 10)).toEqual(["-", "$5,000", "$7,000.50", "Dr"]);
    expect(cells("ve-3").slice(6, 10)).toEqual(["-", "$9,000", "$1,999.50", "Cr"]);
    expect(cells(4).slice(6, 10)).toEqual(["$3,000", "-", "$1,000.50", "Dr"]);

    expect(screen.getByTestId("text-total-bales")).toHaveTextContent("300");
    expect(screen.getByTestId("text-total-debit")).toHaveTextContent("$15,000.50");
    expect(screen.getByTestId("text-total-credit")).toHaveTextContent("$14,000");
    expect(screen.getByText("4 of 4 rows")).toBeInTheDocument();
  });

  it("shows an opening balance card and an inactive customer", async () => {
    openStatement({
      data: statement({
        openingBalance: 250,
        openingBalanceSide: "Cr",
        customer: { ...statement().customer, active: false, phone: null },
      }),
    });
    expect(await screen.findByTestId("text-opening-balance")).toHaveTextContent("$250");
    expect(screen.getByTestId("badge-customer-status")).toHaveTextContent("Inactive");
    expect(screen.queryByTestId("text-customer-phone")).toBeNull();
  });

  it("filters rows by destination and recomputes the totals", async () => {
    const page = openStatement();
    await screen.findByTestId("row-balance-1");
    await page.user.type(screen.getByTestId("input-filter-destination"), "kolw");
    expect(screen.queryByTestId("row-balance-1")).toBeNull();
    expect(screen.getByText("1 of 4 rows")).toBeInTheDocument();
    expect(screen.getByTestId("text-total-bales")).toHaveTextContent("60");
    expect(screen.getByTestId("text-total-debit")).toHaveTextContent("$3,000");
    expect(screen.getByTestId("text-total-credit")).toHaveTextContent("$0");

    await page.user.clear(screen.getByTestId("input-filter-destination"));
    await page.user.type(screen.getByTestId("input-filter-destination"), "Mali");
    expect(screen.getByTestId("text-no-transactions")).toHaveTextContent("No rows match the current filters");
    await page.user.click(screen.getByTestId("button-clear-filters"));
    expect(screen.getByText("4 of 4 rows")).toBeInTheDocument();
  });

  it("filters rows by the Type column and keeps each row's server balance", async () => {
    const page = openStatement();
    await screen.findByTestId("row-balance-1");
    await page.user.click(screen.getByTestId("factory-customer-statement-desktop-type"));
    const filter = await screen.findByRole("dialog", { name: "Type column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "INVOICE" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

    expect(screen.queryByTestId("row-balance-2")).toBeNull();
    expect(screen.queryByTestId("row-balance-ve-3")).toBeNull();
    expect(cells(4).slice(6, 10)).toEqual(["$3,000", "-", "$1,000.50", "Dr"]);
    expect(screen.getByTestId("factory-customer-statement-filtered")).toHaveTextContent(/2.*4/);
    expect(screen.getByTestId("text-total-debit")).toHaveTextContent("$15,000.50");
    expect(screen.getByTestId("text-total-credit")).toHaveTextContent("$0");
    expect(within(screen.getByTestId("factory-customer-statement-filters")).queryByText("Debit")).toBeNull();
  });

  it("opens an invoice row on its invoice page", async () => {
    const page = openStatement();
    await page.user.click(await screen.findByTestId("text-balance-type-4"));
    expect(page.path()).toBe("/factory/sales/invoices/78");
  });

  it("saves the statement note and a changed row note", async () => {
    const page = openStatement({
      api: (api) =>
        api
          .patch("/api/factory/customers/:id/statement-note", { ok: true })
          .patch("/api/factory/customers/:id/balance/:entry/note", { ok: true }),
    });
    const note = await screen.findByTestId("textarea-statement-note");
    expect(note).toHaveValue("Pay by the 30th");
    await page.user.clear(note);
    await page.user.type(note, "Net 30");
    await page.user.click(screen.getByTestId("button-save-statement-note"));
    expect(await screen.findByText("Note saved")).toBeInTheDocument();

    // Unchanged row notes and voucher rows send nothing; a changed one is saved on blur.
    await page.user.click(screen.getByTestId("input-row-note-1"));
    await page.user.tab();
    expect(screen.getByTestId("input-row-note-ve-3")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-row-note-2"), "Bank transfer");
    await page.user.tab();
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "PATCH", path: "/api/factory/customers/42/statement-note", body: { statementNote: "Net 30" } },
        { method: "PATCH", path: "/api/factory/customers/42/balance/2/note", body: { rowNote: "Bank transfer" } },
      ])
    );
  });

  it("reports failed note saves", async () => {
    const page = openStatement({
      api: (api) =>
        api
          .patch("/api/factory/customers/:id/statement-note", respond(500, { message: "down" }))
          .patch("/api/factory/customers/:id/balance/:entry/note", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByTestId("button-save-statement-note"));
    expect(await screen.findByText("Failed to save note")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-row-note-4"), "x");
    await page.user.tab();
    expect(await screen.findByText("Failed to save row note")).toBeInTheDocument();
  });

  it("gives View Only users a read-only statement", async () => {
    const page = openStatement({ role: "View Only" });
    expect(await screen.findByTestId("textarea-statement-note")).toHaveAttribute("readonly");
    expect(screen.queryByTestId("button-save-statement-note")).toBeNull();
    expect(screen.getByTestId("input-row-note-1")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("downloads the statement PDF and Excel for the current filters", async () => {
    const page = openStatement();
    serveFile(
      page.api,
      "/api/factory/customers/42/statement/export-pdf?destination=Lub",
      "%PDF-1.4 st",
      "application/pdf"
    );
    serveFile(
      page.api,
      "/api/factory/customers/42/statement/export-excel?destination=Lub",
      "PK\u0003\u0004 sheet",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    await screen.findByTestId("row-balance-1");
    await page.user.type(screen.getByTestId("input-filter-destination"), "Lub");
    await page.user.click(screen.getByTestId("button-export-pdf"));
    await page.user.click(screen.getByTestId("button-export-excel"));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(2));
    const [[pdf, pdfName], [xlsx, xlsxName]] = downloads.downloadBlob.mock.calls;
    expect(pdfName).toMatch(/^customer-statement-42.*\.pdf$/);
    expect(await (pdf as Blob).text()).toBe("%PDF-1.4 st");
    expect(xlsxName).toMatch(/^customer-statement-42.*\.xlsx$/);
    expect(await (xlsx as Blob).text()).toBe("PK\u0003\u0004 sheet");
  });

  it("reports a failed export instead of saving a broken file", async () => {
    const page = openStatement({
      api: (api) => api.get("/api/factory/customers/:id/statement/export-excel", respond(500, { message: "x" })),
    });
    await page.user.click(await screen.findByTestId("button-export-excel"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(downloads.downloadBlob).not.toHaveBeenCalled();
  });

  it("shows a loading state, then an empty statement", async () => {
    openStatement({ data: statement({ balanceHistory: [], invoices: [], currentBalance: 0 }) });
    expect(screen.getByText("Loading customer statement…")).toBeInTheDocument();
    expect(await screen.findByTestId("text-no-transactions")).toHaveTextContent("No transactions yet");
    expect(screen.getByTestId("text-current-balance")).toHaveTextContent("$0");
  });

  it("keeps the last statement visible when a refresh fails", async () => {
    let reply: ReturnType<typeof respond> | ReturnType<typeof statement> = statement();
    const page = openStatement({
      data: (api) =>
        api.get(STATEMENT_URL, () => reply).patch("/api/factory/customers/:id/statement-note", { ok: true }),
    });
    await screen.findByTestId("row-balance-1");
    reply = respond(500, { message: "Ledger offline" });
    // Saving the note refreshes the statement, which now fails.
    await page.user.click(screen.getByTestId("button-save-statement-note"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load the customer statement");
    expect(alert).toHaveTextContent("Showing the last loaded statement.");
    expect(screen.getByTestId("text-current-balance")).toHaveTextContent("$1,000.50");
    reply = statement({ currentBalance: 20, balanceHistory: [] });
    await page.user.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByTestId("text-current-balance")).toHaveTextContent("$20"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
