/**
 * The order-wide dispatch dashboard under "Advanced reports": truck postings,
 * charges, ERP PO files, the audit history, accounting warnings and the Excel
 * report. It only reads, so no test here may see a write.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads } from "../downloads";
import { openDispatch } from "./loadingDispatchPage";
import {
  CLOSURE_EVENT,
  HISTORY,
  historyPage,
  overview,
  OVERVIEW,
  PHYSICAL_EVENT,
  READINESS,
  readiness,
} from "./dispatchDashboardFixtures";

const LOADING = "/factory/sales/loading/dispatch/42";
let page: RenderedPage;
afterEach(() => {
  vi.restoreAllMocks();
});

async function openDashboard(api?: RenderPageOptions["api"]) {
  page = openDispatch({
    role: "Admin",
    api: (fake) => {
      fake.get(OVERVIEW, overview());
      fake.get(READINESS, readiness());
      fake.get(HISTORY, historyPage([]));
      api?.(fake);
    },
  });
  await page.user.click(await screen.findByTestId("dispatch-toggle-advanced"));
  return screen.findByTestId("factory-dispatch-order-financial-dashboard");
}

async function openTab(board: HTMLElement, id: string) {
  await page.user.click(await within(board).findByTestId(`dispatch-dashboard-tab-${id}`));
}

describe("Dispatch order dashboard", () => {
  it("shows each truck's posting, finds one by its PO number and opens it", async () => {
    const board = await openDashboard();
    const posted = await within(board).findByTestId("dispatch-overview-trip-7");
    expect(posted).toHaveTextContent("Trip #001ClosedPosted");
    expect(posted).toHaveTextContent("2 bales · 100.00 kg");
    expect(posted).toHaveTextContent("+ 300.00 / − 50.00");
    expect(posted).toHaveTextContent("$ 1,500.00");
    expect(posted).toHaveTextContent("Generated — import not confirmed");
    const open = within(board).getByTestId("dispatch-overview-trip-8");
    expect(open).toHaveTextContent("+ — / − —");
    expect(open).toHaveTextContent("Closed: — · POST ID: Not posted");
    expect(within(board).getByText("1 / 2")).toBeInTheDocument();
    expect(within(board).getByText("Not finalized")).toBeInTheDocument();
    expect(within(board).queryByTestId("factory-dispatch-accounting-attention")).toBeNull();

    const search = within(board).getByRole("textbox", { name: "Search financial trip reports" });
    await page.user.type(search, "po-88");
    expect(within(board).queryByTestId("dispatch-overview-trip-8")).toBeNull();
    await page.user.type(search, "x");
    expect(within(board).getByText("No matching trips.")).toBeInTheDocument();
    await page.user.clear(search);
    await page.user.click(
      within(within(board).getByTestId("dispatch-overview-trip-8")).getByRole("button", { name: "Open trip" })
    );
    expect(page.path()).toBe(`${LOADING}/8`);
    expect(page.writes()).toEqual([]);
  });

  it("filters the trucks by a column", async () => {
    const board = await openDashboard();
    await within(board).findByTestId("dispatch-overview-trip-7");
    await page.user.click(within(board).getByTestId("dispatch-overview-trips-desktop-status"));
    const filter = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(filter).findByRole("checkbox", { name: "OPEN" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(within(board).queryByTestId("dispatch-overview-trip-7")).toBeNull());
    expect(within(board).getByTestId("dispatch-overview-trip-8")).toBeInTheDocument();
  });

  it("lists charges with their account and voucher, apart from the original order charges", async () => {
    const board = await openDashboard();
    await openTab(board, "charges");
    const row = (name: string) => within(board).getByText(name).closest(".rounded-lg");
    expect(row("Freight")).toHaveTextContent("Trip #1 · 4100 — Freight income · Voucher #71$ 300.00");
    expect(row("Loyalty")).toHaveTextContent("DiscountDraftTrip #1 · 4100 — − $ 50.00");
    expect(row("Port fee")).toHaveTextContent(
      "Original orderUnlinkedParent loading · Ledger account missing · Offset 2100$ 40.00"
    );
    expect(within(board).getByText("Posted internal expenses").nextSibling).toHaveTextContent("$ 75.00");
  });

  it("shows which ERP PO files were generated and opens the trip that exports one", async () => {
    const board = await openDashboard();
    await openTab(board, "po_files");
    expect(within(board).getByText("ERP PO: PO-88 · Supplier: SUP-1")).toBeInTheDocument();
    expect(within(board).getByText("ERP PO: — · Supplier: —")).toBeInTheDocument();
    expect(within(board).getByText("Import status: Not exported")).toBeInTheDocument();
    await page.user.click(within(board).getAllByRole("button", { name: "Open PO export" })[0]);
    expect(page.path()).toBe(`${LOADING}/7`);
  });

  it("pages through the audit history, opens an event and narrows it by source and truck", async () => {
    const board = await openDashboard((api) =>
      api.get(HISTORY, ({ query }) => {
        if (query.get("source") === "FINANCIAL") return historyPage([]);
        return query.get("cursor") ? historyPage([CLOSURE_EVENT]) : historyPage([PHYSICAL_EVENT], "older-1");
      })
    );
    await openTab(board, "history");
    expect(await within(board).findByText("Bale scan removed")).toBeInTheDocument();
    expect(within(board).getByText("Trip ID #7 · loader · Reason: Wrong truck")).toBeInTheDocument();
    expect(within(board).getByText("Load all older events before using column filters.")).toBeInTheDocument();
    await page.user.click(within(board).getByRole("button", { name: "Load older events" }));
    expect(await within(board).findByText("Order-wide · supervisor")).toBeInTheDocument();
    expect(within(board).queryByRole("button", { name: "Load older events" })).toBeNull();
    expect(within(board).getByTestId("dispatch-overview-history-desktop-event")).toBeInTheDocument();

    const details = within(board).getAllByRole("button", { name: "Original event details" })[0];
    await page.user.click(details);
    expect(within(board).getByText(/"baleReference": "BL-0001"/)).toBeInTheDocument();
    await page.user.click(details);
    expect(within(board).queryByText(/"baleReference"/)).toBeNull();

    await page.user.click(within(board).getByRole("combobox", { name: "Activity history dispatch" }));
    await page.user.click(await screen.findByRole("option", { name: "Trip #2" }));
    await page.user.click(within(board).getByRole("combobox", { name: "Activity history source" }));
    await page.user.click(await screen.findByRole("option", { name: "Financial & invoice" }));
    expect(await within(board).findByText("No history events match this filter.")).toBeInTheDocument();
    const before = page.api.callsTo("GET", HISTORY);
    expect(before[before.length - 1].query.toString()).toBe("source=FINANCIAL&limit=25&dispatchId=8");
    await page.user.click(within(board).getByRole("button", { name: "Refresh history" }));
    await waitFor(() => expect(page.api.callsTo("GET", HISTORY)).toHaveLength(before.length + 1));
  });

  it("says why the history could not be read", async () => {
    const board = await openDashboard((api) => api.get(HISTORY, respond(503, { message: "Audit store is busy" })));
    await openTab(board, "history");
    expect(await within(board).findByText("Audit store is busy")).toBeInTheDocument();
  });

  it("names the final invoice, its signature and the postings it includes", async () => {
    const board = await openDashboard((api) =>
      api.get(
        OVERVIEW,
        overview(
          {
            notices: ["One truck has no PO file."],
            invoice: {
              status: "FINALIZED",
              invoiceNumber: "INV-0042",
              signedAt: "2026-11-02T15:00:00.000Z",
              signedBy: "3",
              finalizedAt: "2026-11-02T16:00:00.000Z",
              includedPostingIds: ["31", "32"],
              finalizationVoucherIds: ["90"],
            },
          },
          { signed: true, finalized: true, invoiceTotal: "1540.00" }
        )
      )
    );
    const evidence = await within(board).findByTestId("dispatch-combined-invoice-evidence");
    expect(evidence).toHaveTextContent("Final consolidated invoice · INV-0042");
    expect(evidence).toHaveTextContent("· User 3");
    expect(evidence).toHaveTextContent("Original truck postings: 2 · Final invoice vouchers: 1");
    expect(evidence).toHaveTextContent("One invoice finalized");
    expect(within(board).getByText("$ 1,540.00")).toBeInTheDocument();
    expect(within(board).getByText("Invoice INV-0042")).toBeInTheDocument();
    expect(within(board).getByText("One truck has no PO file.")).toBeInTheDocument();
  });

  it.each([
    [true, "Signed, awaiting invoice"],
    [false, "Not yet signed"],
  ])("tells a signed reconciliation from an unsigned one (%s)", async (signed, text) => {
    const board = await openDashboard((api) =>
      api.get(
        OVERVIEW,
        overview(
          {
            invoice: {
              status: "DRAFT",
              invoiceNumber: null,
              signedAt: null,
              signedBy: null,
              finalizedAt: null,
              includedPostingIds: [],
              finalizationVoucherIds: [],
            },
          },
          { signed }
        )
      )
    );
    const evidence = await within(board).findByTestId("dispatch-combined-invoice-evidence");
    expect(evidence).toHaveTextContent("Order-wide reconciliation");
    expect(evidence).toHaveTextContent(text);
  });

  it("reports accounting discrepancies with the expected and observed amounts", async () => {
    const missing = { ready: false, missing: ["consolidations"], checkedAt: "2026-11-03T08:00:00.000Z" };
    const board = await openDashboard((api) =>
      api.get(
        READINESS,
        readiness({
          invoice: missing,
          integrity: {
            finalized: false,
            signedReconciliation: false,
            passed: false,
            verifiedAt: "2026-11-03T08:00:00.000Z",
            checks: [
              { code: "A", state: "PASS", message: "Trips agree" },
              { code: "B", state: "BLOCK", message: "Receivable differs", expected: "1500.00", observed: "1450.00" },
              { code: "C", state: "BLOCK", message: "Voucher missing" },
            ],
          },
        })
      )
    );
    const attention = await within(board).findByTestId("factory-dispatch-accounting-attention");
    expect(attention).toHaveTextContent("Required database accounting protections are not installed.");
    expect(attention).toHaveTextContent("2 accounting discrepancy(s) detected automatically");
    expect(attention).toHaveTextContent("Receivable differs · Expected: 1500.00 · Observed: 1450.00");
    expect(attention).not.toHaveTextContent("Trips agree");
  });

  it("says when the automatic accounting check is unavailable", async () => {
    const board = await openDashboard((api) => api.get(READINESS, respond(500, { message: "boom" })));
    expect(await within(board).findByTestId("factory-dispatch-accounting-attention")).toHaveTextContent(
      "Automatic accounting verification is temporarily unavailable."
    );
  });

  it("explains a failed overview and shows it after Refresh", async () => {
    const board = await openDashboard((api) => api.get(OVERVIEW, respond(500, { message: "Overview is offline" })));
    expect(await within(board).findByText("Overview is offline")).toBeInTheDocument();
    page.api.get(OVERVIEW, overview());
    await page.user.click(within(board).getByTestId("button-refresh-dispatch-overview"));
    expect(await within(board).findByTestId("dispatch-overview-trip-7")).toBeInTheDocument();
  });

  it("downloads the order report, and says why when it cannot", async () => {
    const saved = captureDownloads();
    const board = await openDashboard((api) =>
      api.get(
        `${OVERVIEW}/report.xlsx`,
        () =>
          new Response(new Uint8Array([0x50, 0x4b, 3, 4]), {
            headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
          })
      )
    );
    await page.user.click(within(board).getByTestId("button-export-dispatch-order-excel"));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 10_000 });
    expect(saved[0].name).toMatch(/dispatch.order.42.*\.xlsx$/i);
    page.api.get(`${OVERVIEW}/report.xlsx`, respond(403, { message: "Export is not allowed" }));
    await page.user.click(within(board).getByTestId("button-export-dispatch-order-excel"));
    expect(await screen.findByText("Export is not allowed")).toBeInTheDocument();
  });

  it.each([
    ["Physical report", `${LOADING}/report`],
    ["Verify all trips", `${LOADING}/compare`],
  ])("%s leaves for its own screen", async (name, path) => {
    const board = await openDashboard();
    await page.user.click(within(board).getByRole("button", { name }));
    expect(page.path()).toBe(path);
  });
});

describe("Dispatch overview tabs", () => {
  it("shows the finalized invoice and its total", async () => {
    page = openDispatch({
      role: "Admin",
      api: (api) => {
        api.get(
          OVERVIEW,
          overview({ notices: ["Check truck 2"] }, { finalized: true, signed: true, invoiceTotal: "1540.00" })
        );
        api.get(
          READINESS,
          readiness({
            integrity: { finalized: true, signedReconciliation: true, passed: false, verifiedAt: "", checks: [] },
          })
        );
      },
    });
    await page.user.click(await screen.findByTestId("dispatch-simple-tab-invoice"));
    expect(await screen.findByText("Final invoice total")).toBeInTheDocument();
    expect(screen.getByText("Final invoice total").nextSibling).toHaveTextContent("$ 1,540.00");
    expect(await screen.findByRole("alert")).toHaveTextContent("Accounting protection or integrity needs attention.");
    expect(screen.getByText("Check truck 2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("dispatch-open-final-comparison"));
    expect(page.path()).toBe(`${LOADING}/compare`);
  });

  it("does not show amounts before the accounting tables exist", async () => {
    page = openDispatch({
      role: "Admin",
      api: (api) => {
        api.get(OVERVIEW, overview({ schemaReady: false }));
        api.get(READINESS, readiness());
      },
    });
    await page.user.click(await screen.findByTestId("dispatch-simple-tab-invoice"));
    expect(await screen.findByText("Not available")).toBeInTheDocument();
    expect(screen.getByText("Pending finalization")).toBeInTheDocument();
    expect(screen.getByText("Awaiting final comparison")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("dispatch-simple-tab-charges"));
    expect(await screen.findByText("Port fee")).toBeInTheDocument();
    expect(screen.getByText("No ledger account")).toBeInTheDocument();
  });

  it("says why the financial tabs could not load", async () => {
    page = openDispatch({
      role: "Admin",
      api: (api) => {
        api.get(OVERVIEW, respond(500, { message: "Finance is offline" }));
        api.get(READINESS, readiness());
      },
    });
    await page.user.click(await screen.findByTestId("dispatch-simple-tab-charges"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Finance is offline");
  });

  it("says when no charges are recorded", async () => {
    page = openDispatch({ role: "Admin", api: (api) => api.get(OVERVIEW, overview({ charges: [] })) });
    await page.user.click(await screen.findByTestId("dispatch-simple-tab-charges"));
    expect(await screen.findByText("No charges recorded yet.")).toBeInTheDocument();
  });
});
