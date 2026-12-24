/**
 * Invoice loading scanner (/factory/invoices/:id/loading-scan): a finalized
 * invoice is loaded onto trucks in sessions. The open session resumes on its
 * own; bales are scanned by reference (+Enter), removed, and the session is
 * completed or cancelled. Remaining lines, past sessions, bale references and
 * the exports are shown. Only the browser download is replaced.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryInvoiceLoadingScan from "@/pages/factory/factoryinvoiceloadingscan/FactoryInvoiceLoadingScan";
import type { LoadingSummaryResponse } from "@/pages/factory/factoryinvoiceloadingscan/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { SESSIONS, SUMMARY, loadingSummary, withoutOpenSession } from "./invoiceLoadingFixtures";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: download }));

afterEach(() => download.mockReset());

function openScanner(options: RenderPageOptions & { summary?: LoadingSummaryResponse } = {}) {
  const { api, summary, ...rest } = options;
  return renderPage(<FactoryInvoiceLoadingScan />, {
    appMode: "factory",
    route: "/factory/invoices/15/loading-scan",
    ...rest,
    api: (fake) => {
      fake.get(SUMMARY, summary ?? loadingSummary());
      api?.(fake);
    },
  });
}

async function scan(page: ReturnType<typeof openScanner>, code: string) {
  await page.user.type(await screen.findByTestId("input-scanner"), code + "{Enter}");
}

describe("Invoice loading scanner", () => {
  it("resumes the open session with progress and remaining lines", async () => {
    const page = openScanner();
    expect(await screen.findByText("Active Session #21")).toBeInTheDocument();
    expect(screen.getByTestId("text-invoice-title")).toHaveTextContent("INV-0015");
    expect(screen.getByTestId("text-loaded-bales")).toHaveTextContent("2");
    expect(screen.getByText("of 4 bales")).toBeInTheDocument();
    expect(screen.getByTestId("text-remaining-bales")).toHaveTextContent("2");
    expect(screen.getByText("2 sessions")).toBeInTheDocument();
    expect(screen.getByText("1 line fully loaded")).toBeInTheDocument();
    expect(screen.getByTestId("row-line-1")).toHaveTextContent("SHIRT-AMixed shirts3112");
    expect(screen.queryByTestId("row-line-2")).toBeNull();
    expect(screen.getByTestId("row-scanned-bale-101")).toHaveTextContent("1BL-1SHIRT-AMixed shirts50.500");
    await waitFor(() =>
      expect(page.api.callsTo("GET", SUMMARY).some((call) => call.query.get("sessionId") === "21")).toBe(true)
    );
  });

  it("resumes the open session from its first answer, without a second read", async () => {
    const page = openScanner({ summary: loadingSummary({ currentSessionId: 21 }) });
    expect(await screen.findByTestId("row-scanned-bale-101")).toBeInTheDocument();
    expect(page.api.callsTo("GET", SUMMARY).map((call) => call.query.get("sessionId"))).toEqual(["open"]);
  });

  it("reports a missing invoice at once, but retries a failed read", async () => {
    const missing = openScanner({ api: (api) => api.get(SUMMARY, respond(404, { message: "Invoice not found" })) });
    expect(await screen.findByText("Invoice not found")).toBeInTheDocument();
    expect(missing.api.callsTo("GET", SUMMARY)).toHaveLength(1);
    missing.unmount();

    const failed = openScanner({ api: (api) => api.get(SUMMARY, respond(500, { message: "Try later" })) });
    await waitFor(() => expect(failed.api.callsTo("GET", SUMMARY)).toHaveLength(2), { timeout: 4000 });
  });

  it("scans a typed reference into the session", async () => {
    const page = openScanner({
      api: (api) => api.post(`${SESSIONS}/21/scan-bale`, { bale: { referenceNumber: "BL-2" } }),
    });
    await scan(page, "  BL-2 ");
    await waitFor(() => expect(page.sent("POST", `${SESSIONS}/21/scan-bale`)).toEqual([{ barcode: "BL-2" }]));
    expect(await screen.findByTestId("text-scan-feedback")).toHaveTextContent("Scanned: BL-2");
    expect(screen.getByTestId("input-scanner")).toHaveValue("");
  });

  it("explains a refused scan", async () => {
    const page = openScanner({
      api: (api) =>
        api.post(`${SESSIONS}/21/scan-bale`, respond(409, { message: "Bale BL-4 has already been loaded" })),
    });
    await scan(page, "BL-4");
    expect(await screen.findByTestId("text-scan-feedback")).toHaveTextContent("Bale BL-4 has already been loaded");
  });

  it("cannot submit an empty reference", async () => {
    const page = openScanner();
    await scan(page, "   ");
    expect(screen.getByTestId("button-scan-submit")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("removes a bale from the active session", async () => {
    const page = openScanner({ api: (api) => api.delete(`${SESSIONS}/:id/bales/:baleId`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-remove-bale-101"));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: `${SESSIONS}/21/bales/101`, body: undefined }])
    );
    expect(await screen.findByText("Bale removed and returned to unloaded.")).toBeInTheDocument();
  });

  it("completes the session after confirmation", async () => {
    const page = openScanner({ api: (api) => api.post(`${SESSIONS}/21/complete`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-complete-session"));
    const dialog = await screen.findByRole("alertdialog", { name: "Complete loading session?" });
    expect(dialog).toHaveTextContent("This will mark session #21 as COMPLETED with 1 bale.");
    await page.user.click(within(dialog).getByTestId("button-confirm-complete"));
    await waitFor(() => expect(page.api.callsTo("POST", `${SESSIONS}/21/complete`)).toHaveLength(1));
    expect(await screen.findByText("Loading session completed successfully.")).toBeInTheDocument();
  });

  it("cancels the session after confirmation and reports a refusal", async () => {
    const page = openScanner({
      api: (api) => api.post(`${SESSIONS}/21/cancel`, respond(409, { message: "Session already closed" })),
    });
    await page.user.click(await screen.findByTestId("button-cancel-session"));
    await page.user.click(await screen.findByTestId("button-confirm-cancel-session"));
    expect(await screen.findByText("Session already closed")).toBeInTheDocument();
    expect(screen.getByText("Active Session #21")).toBeInTheDocument();
  });

  it("starts a new session with the truck details and remembers them", async () => {
    const page = openScanner({
      summary: withoutOpenSession(),
      api: (api) => api.post("/api/factory/invoices/15/loading-sessions", { session: { id: 22 } }),
    });
    await page.user.click(await screen.findByTestId("button-show-start-form"));
    await page.user.type(screen.getByLabelText("Truck No."), "BAZ 99");
    await page.user.type(screen.getByLabelText("Driver Name"), "Bwalya");
    expect(JSON.parse(window.localStorage.getItem("loading-scan-form-15") ?? "{}")).toEqual({
      truckNo: "BAZ 99",
      driverName: "Bwalya",
    });
    await page.user.click(screen.getByTestId("button-create-session"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/invoices/15/loading-sessions")).toEqual([
        { truckNo: "BAZ 99", driverName: "Bwalya" },
      ])
    );
    expect(await screen.findByText("Loading session #22 is now open.")).toBeInTheDocument();
  });

  it("creates a proforma for the bales left behind and opens it", async () => {
    const page = openScanner({
      summary: withoutOpenSession(),
      api: (api) =>
        api.post("/api/factory/invoices/15/create-remaining-proforma", { proformaId: 55, proformaName: "PF-55" }),
    });
    expect(await screen.findByText("2 bales not loaded")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-create-remaining-proforma"));
    await waitFor(() => expect(page.path()).toBe("/factory/sales/proformas/55"));
    expect(page.writes()).toEqual([
      { method: "POST", path: "/api/factory/invoices/15/create-remaining-proforma", body: undefined },
    ]);
  });

  it("shows a past session's bales and removes one", async () => {
    const page = openScanner({
      summary: withoutOpenSession(),
      api: (api) => api.delete(`${SESSIONS}/:id/bales/:baleId`, { ok: true }),
    });
    expect(await screen.findByTestId("row-session-20")).toHaveTextContent("ABZ 1234 / Mwila");
    await page.user.click(screen.getByRole("button", { name: "View & manage bales" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("row-view-session-bale-104")).toHaveTextContent("BL-4JEANSDenim45.000");
    await page.user.click(within(dialog).getByTestId("button-delete-session-bale-104"));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: `${SESSIONS}/20/bales/104`, body: undefined }])
    );
  });

  it("lists every bale reference behind an invoice line", async () => {
    const page = openScanner();
    await page.user.click(await screen.findByTestId("button-scan-bale-refs-1"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("3 total · 1 loaded · 2 pending");
    expect(within(dialog).getByText("Loaded").nextSibling).toHaveTextContent("BL-1");
    expect(within(dialog).getByText("Not Yet Loaded").nextSibling).toHaveTextContent("BL-2BL-3");
  });

  it("refuses to save a full-report download that is not an Excel workbook", async () => {
    const page = openScanner({
      api: (api) => api.get("/api/factory/invoices/15/loading-report/export/excel", { message: "not a workbook" }),
    });
    await page.user.click(await screen.findByTestId("button-export-full-report"));
    await page.user.click(await screen.findByTestId("button-export-report-excel"));
    expect(
      await screen.findByText("The server returned an invalid Excel file. Please retry or contact support.")
    ).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/factory/invoices/15/loading-report/export/excel")).toHaveLength(1);
    expect(download).not.toHaveBeenCalled();
  });

  it("explains a failed session export", async () => {
    const page = openScanner({
      api: (api) => api.get(`${SESSIONS}/21/export/excel`, respond(500, { message: "Export service down" })),
    });
    await page.user.click(await screen.findByTestId("button-export-session"));
    await page.user.click(await screen.findByTestId("button-export-session-excel"));
    expect(await screen.findByText("Export service down")).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });

  it("says when the invoice is fully loaded", async () => {
    openScanner({
      summary: withoutOpenSession({
        totals: { invoiceBales: 4, alreadyLoaded: 4, remaining: 0 },
        lines: [],
      }),
    });
    expect(
      await screen.findByText(/This invoice is fully loaded — all 4 bales have been assigned/)
    ).toBeInTheDocument();
    expect(screen.getByText("All lines fully loaded")).toBeInTheDocument();
    expect(screen.queryByTestId("button-show-start-form")).toBeNull();
  });

  it("offers to start when nothing has been loaded", async () => {
    const page = openScanner({ summary: withoutOpenSession({ sessions: [] }) });
    expect(await screen.findByText("No loading sessions yet for this invoice.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-start-form-empty"));
    expect(screen.getByTestId("button-create-session")).toBeInTheDocument();
  });

  it("shows a load failure with a way back to the invoice", async () => {
    const page = openScanner({ api: (api) => api.get(SUMMARY, respond(404, { message: "Invoice 15 not found" })) });
    expect(await screen.findByText("Invoice 15 not found")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Back to Invoice/ }));
    expect(page.path()).toBe("/factory/sales/invoices/15");
  });
});
