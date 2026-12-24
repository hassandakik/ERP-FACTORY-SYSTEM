/**
 * Invoice loading sessions: what happens to the screen when a session is closed,
 * the refusals, the start form, past sessions and the four report downloads.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import FactoryInvoiceLoadingScan from "@/pages/factory/factoryinvoiceloadingscan/FactoryInvoiceLoadingScan";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads } from "../downloads";
import {
  activeBale,
  completedSession,
  loadingSummary,
  openSession,
  SESSIONS,
  SUMMARY,
  withoutOpenSession,
} from "./invoiceLoadingFixtures";

const START = "/api/factory/invoices/15/loading-sessions";
const PROFORMA = "/api/factory/invoices/15/create-remaining-proforma";

afterEach(() => vi.unstubAllGlobals());

function openPage(api: RenderPageOptions["api"], options: RenderPageOptions = {}) {
  return renderPage(<FactoryInvoiceLoadingScan />, {
    appMode: "factory",
    route: "/factory/invoices/15/loading-scan",
    ...options,
    api: (fake) => {
      fake.get(SUMMARY, loadingSummary());
      api?.(fake);
    },
  });
}

describe("Closing an invoice loading session", () => {
  it.each([
    ["button-complete-session", "button-confirm-complete", "complete", "COMPLETED" as const],
    ["button-cancel-session", "button-confirm-cancel-session", "cancel", "CANCELLED" as const],
  ])("leaves the scanner after %s", async (button, confirm, action, status) => {
    let closed = false;
    const page = openPage((api) => {
      api.get(SUMMARY, () =>
        closed
          ? loadingSummary({ sessions: [completedSession, { ...openSession, status }], currentSessionBales: [] })
          : loadingSummary()
      );
      api.post(`${SESSIONS}/21/${action}`, () => {
        closed = true;
        return { success: true };
      });
    });
    await page.user.click(await screen.findByTestId(button));
    await page.user.click(await screen.findByTestId(confirm));
    await waitFor(() => expect(screen.getByTestId("row-session-21")).toHaveTextContent(new RegExp(status, "i")));
    await waitFor(() => expect(screen.queryByText("Active Session #21")).toBeNull());
    expect(screen.queryByTestId("input-scanner")).toBeNull();
    expect(screen.getByTestId("button-show-start-form")).toBeInTheDocument();
  });

  it("keeps the session open when completing it or removing a bale is refused", async () => {
    const page = openPage((api) => {
      api.post(`${SESSIONS}/21/complete`, respond(409, { message: "Session has no bales" }));
      api.delete(`${SESSIONS}/:id/bales/:baleId`, respond(409, { message: "Bale already delivered" }));
    });
    await page.user.click(await screen.findByTestId("button-remove-bale-101"));
    expect(await screen.findByText("Bale already delivered")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-complete-session"));
    await page.user.click(await screen.findByTestId("button-cancel-complete-dialog"));
    expect(page.api.callsTo("POST", `${SESSIONS}/21/complete`)).toEqual([]);
    await page.user.click(screen.getByTestId("button-complete-session"));
    await page.user.click(await screen.findByTestId("button-confirm-complete"));
    expect(await screen.findByText("Session has no bales")).toBeInTheDocument();
    expect(screen.getByText("Active Session #21")).toBeInTheDocument();
  });
});

describe("Starting an invoice loading session", () => {
  it("sends the note, shows a refusal and lets the form be closed", async () => {
    window.localStorage.setItem("loading-scan-form-15", "{not json");
    const page = openPage((api) => {
      api.get(SUMMARY, withoutOpenSession());
      api.post(START, respond(409, { message: "Another session is open" }));
    });
    await page.user.click(await screen.findByTestId("button-show-start-form"));
    await page.user.type(screen.getByLabelText("Notes"), "Gate 2");
    await page.user.click(screen.getByTestId("button-create-session"));
    expect(await screen.findByText("Another session is open")).toBeInTheDocument();
    expect(page.sent("POST", START)).toEqual([{ notes: "Gate 2" }]);
    expect(JSON.parse(window.localStorage.getItem("loading-scan-form-15") ?? "")).toEqual({ notes: "Gate 2" });
    await page.user.click(screen.getByTestId("button-cancel-start-form"));
    expect(screen.queryByTestId("button-create-session")).toBeNull();
    expect(screen.getByTestId("button-show-start-form")).toBeInTheDocument();
  });

  it("says why the proforma for the remaining bales was not created", async () => {
    const page = openPage((api) => {
      api.get(SUMMARY, withoutOpenSession({ totals: { invoiceBales: 4, alreadyLoaded: 3, remaining: 1 } }));
      api.post(PROFORMA, respond(422, { message: "Customer has no price list" }));
    });
    expect(await screen.findByText("1 bale not loaded")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-create-remaining-proforma"));
    expect(await screen.findByText("Customer has no price list")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/invoices/15/loading-scan");
  });
});

describe("Invoice loading history", () => {
  it("switches the scanner to another open session", async () => {
    const other = { ...openSession, id: 23, truckNo: "BAZ 7", driverName: "Banda", totalBales: 0 };
    const page = openPage((api) =>
      api.get(SUMMARY, ({ query }) =>
        loadingSummary({
          sessions: [completedSession, openSession, other],
          currentSessionBales: query.get("sessionId") === "23" ? [] : [activeBale],
        })
      )
    );
    await page.user.click(await screen.findByTestId("button-resume-session-23"));
    expect(await screen.findByText("Active Session #23")).toBeInTheDocument();
    expect(screen.getAllByText("BAZ 7").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("row-scanned-bale-101")).toBeNull();
    expect(screen.getByTestId("button-complete-session")).toBeDisabled();
    expect(screen.getByTestId("button-resume-session-21")).toBeInTheDocument();
  });

  it("warns once a truck holds fifty bales", async () => {
    openPage((api) =>
      api.get(
        SUMMARY,
        loadingSummary({
          currentSessionBales: Array.from({ length: 50 }, (_, index) => ({
            ...activeBale,
            id: index,
            baleId: 500 + index,
            articleCode: null,
            productName: null,
            weightKg: "",
          })),
        })
      )
    );
    expect(await screen.findByText(/This load has reached 50 bales/)).toBeInTheDocument();
    expect(screen.getByTestId("row-scanned-bale-549")).toHaveTextContent("50BL-1——0.000");
  });

  it("closes the session and reference dialogs, also when they hold nothing", async () => {
    const page = openPage((api) => api.get(SUMMARY, withoutOpenSession({ invoiceBales: [] })));
    await page.user.click(await screen.findByTestId("button-view-session-bales-20"));
    expect(await screen.findByText("No bales found in this session.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-scan-bale-refs-1"));
    expect(await screen.findByText("No bale references found for this item.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Invoice loading reports", () => {
  const xlsx = () =>
    new Response(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]), {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    });
  const pdf = () => new Response("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });

  it.each([
    [
      "button-export-full-report",
      "button-export-report-pdf",
      "/api/factory/invoices/15/loading-report/export/pdf",
      pdf,
    ],
    ["button-session-export-20", "button-session-pdf-20", `${SESSIONS}/20/export/pdf`, pdf],
    ["button-session-export-20", "button-session-excel-20", `${SESSIONS}/20/export/excel`, xlsx],
    ["button-export-session", "button-export-session-pdf", `${SESSIONS}/21/export/pdf`, pdf],
    ["button-export-session", "button-export-session-excel", `${SESSIONS}/21/export/excel`, xlsx],
  ])("downloads %s > %s", async (menu, item, path, file) => {
    const saved = captureDownloads();
    const page = openPage((api) => api.get(path, () => file()));
    await page.user.click(await screen.findByTestId(menu));
    await page.user.click(await screen.findByTestId(item));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toMatch(path.endsWith("pdf") ? /\.pdf$/ : /\.xlsx$/);
    expect(page.api.callsTo("GET", path)).toHaveLength(1);
  });

  it("leaves with Escape to the invoice", async () => {
    const page = openPage(undefined);
    expect(await screen.findByText("Active Session #21")).toBeInTheDocument();
    screen.getByTestId("input-scanner").blur();
    await page.user.keyboard("{Escape}");
    expect(page.path()).toBe("/factory/sales/invoices/15");
  });
});
