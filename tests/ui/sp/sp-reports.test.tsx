/** Supplier Partner reports: profit, the developer's correction, the monthly split and the sales form export. */
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SpReports from "@/pages/sp/SpReports";
import type { Phase11Readiness } from "@/pages/sp/golden-coast/contracts";
import { captureDownloads, workbookBytes } from "../downloads";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const CORRECTION = "/api/sp/golden-coast/profit-correction";
const READY = "/api/sp/golden-coast/phase11/profit-splits/monthly-close/readiness";
const CLOSE = "/api/sp/golden-coast/phase11/profit-splits/monthly-close";
const now = new Date();
const MONTH = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
const PROFIT = {
  saleCount: 4,
  totalRevenue: 1000,
  totalCogs: 600,
  grossProfit: 400,
  totalSharedCharges: 20,
  netProfit: 380,
};
const plan: Phase11Readiness["plan"] = {
  periodMonth: MONTH,
  periodStart: `${MONTH}-01`,
  periodEnd: `${MONTH}-28`,
  totalRevenueUsd: "1000.00",
  totalCogsUsd: "600.00",
  totalSharedChargesUsd: "20.00",
  netProfitLossUsd: "380.00",
  freshStartShareUsd: "190.00",
  hassanShareUsd: "190.00",
};
const correction = {
  periodMonth: MONTH,
  sourceNetProfit: "380.00",
  effectiveNetProfit: "350.00",
  adjustment: "-30.00",
  finalized: false,
  correction: { reason: "Late invoice", actorName: null },
};
function open(options: RenderPageOptions = {}) {
  window.history.replaceState(null, "", "/sp/reports"); // the chosen tab lives in the address
  return renderPage(<SpReports />, {
    route: "/sp/reports",
    company: { specialRules: { golden_coast: true } },
    ...options,
    api: (api) => {
      api.get("/api/sp/report/profit", PROFIT);
      api.get("/api/sp/profit-splits", [{ id: 3, periodMonth: "2025-01", ourShare: 60, supplierShare: 40 }]);
      api.get("/api/locations", [{ id: 5, name: "Warehouse" }]);
      api.get("/api/accounts/all", { accounts: [{ id: 9, name: "Petty" }] });
      api.get(READY, { ready: true, alreadyClosed: false, plan });
      api.get(CORRECTION, correction);
      options.api?.(api);
    },
  });
}

describe("profit and loss", () => {
  it("shows each line, costs as negatives, and earlier splits", async () => {
    open();
    expect(await screen.findByTestId("row-sp-pl-0")).toHaveTextContent("$1,000.00");
    expect(screen.getByTestId("row-sp-pl-1")).toHaveTextContent(/600\.00.*\(cost\)/);
    expect(screen.getByTestId("row-sp-pl-4")).toHaveTextContent("$380.00");
    expect(await screen.findByTestId("row-sp-split-3")).toHaveTextContent("Net $100.00");
    expect(screen.queryByTestId("button-sp-developer-edit-profit")).toBeNull();
  });
});

describe("the developer's correction", () => {
  async function openCorrection(options: RenderPageOptions = {}): Promise<RenderedPage> {
    const page = open({ role: "Developer", ...options });
    await page.user.click(await screen.findByTestId("button-sp-developer-edit-profit"));
    await screen.findByTestId("dialog-sp-developer-profit-correction");
    return page;
  }

  it("needs a reason and a whole-cent amount, then sends exactly what was typed", async () => {
    const page = await openCorrection({ api: (api) => api.post(CORRECTION, { ok: true }) });
    expect(screen.getByLabelText("Correct final profit (USD)")).toHaveValue("350.00");
    expect(screen.getByTestId("sp-profit-correction-audit")).toHaveTextContent("Late invoice — Developer");
    const save = screen.getByTestId("button-sp-save-correct-profit");
    expect(save).toBeDisabled();
    fill("input-sp-profit-correction-reason", "  Missing freight  ");
    fill("input-sp-correct-profit", "12.345");
    expect(save).toBeDisabled();
    fill("input-sp-correct-profit", "-12.5");
    await page.user.click(save);
    expect(await screen.findByText("Profit correction saved")).toBeInTheDocument();
    expect(page.sent("POST", CORRECTION)).toEqual([
      {
        periodMonth: MONTH,
        targetNetProfit: "-12.5",
        reason: "Missing freight",
        confirmation: "ADJUST SP PROFIT",
        idempotencyKey: expect.stringMatching(/^sp-profit-\d+-/),
      },
    ]);
    await waitFor(() => expect(screen.queryByTestId("dialog-sp-developer-profit-correction")).toBeNull());
  });

  it("keeps the dialog open when the server refuses, and sends nothing on cancel", async () => {
    const page = await openCorrection({
      api: (api) => api.post(CORRECTION, respond(409, { message: "Month is closed" })),
    });
    fill("input-sp-profit-correction-reason", "Missing freight");
    await page.user.click(screen.getByTestId("button-sp-save-correct-profit"));
    expect(await screen.findByText("Month is closed")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("dialog-sp-developer-profit-correction")).toBeNull());
    expect(page.writes()).toHaveLength(1);
  });

  it("is closed once the month is finalized", async () => {
    open({ role: "Developer", api: (api) => api.get(CORRECTION, { ...correction, finalized: true }) });
    expect(await screen.findByTestId("button-sp-developer-edit-profit")).toBeDisabled();
  });
});

describe("the report period", () => {
  afterEach(() => vi.useRealTimers());

  it("asks for the chosen days and hides the monthly correction outside a full month", async () => {
    const page = open({ role: "Developer" });
    await screen.findByTestId("button-sp-developer-edit-profit");
    await page.user.click(screen.getByTestId("sp-profit-period"));
    await page.user.click(await screen.findByTestId("period-preset-yesterday"));
    await waitFor(() => expect(screen.queryByTestId("button-sp-developer-edit-profit")).toBeNull());
    const query = page.api.callsTo("GET", "/api/sp/report/profit").at(-1)?.query;
    expect(query?.get("startDate")).toBe(query?.get("endDate"));
  });

  it("moves to the new month when one starts while the page is open", async () => {
    vi.useFakeTimers({ now: new Date(2026, 2, 31, 23, 59, 30), shouldAdvanceTime: true });
    const page = open();
    await screen.findByTestId("row-sp-pl-0");
    act(() => void vi.advanceTimersByTime(61_000));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/sp/report/profit").at(-1)?.query.toString()).toBe(
        "startDate=2026-04-01&endDate=2026-04-30"
      )
    );
    await page.user.click(screen.getByTestId("tab-sp-salesform"));
    expect(await screen.findByTestId("input-sp-export-from")).toHaveValue("2026-04-01");
    expect(screen.getByTestId("input-sp-export-to")).toHaveValue("2026-04-30");
  });
});

describe("the monthly split", () => {
  it("posts the reviewed month and links to its journal", async () => {
    const page = open({
      api: (api) => api.post(CLOSE, { voucher: { id: 77, voucherNumber: "JV-77" } }),
    });
    const split = await screen.findByTestId("button-sp-split-selected-month");
    await waitFor(() => expect(split).toBeEnabled());
    await page.user.click(split);
    expect(await screen.findByRole("dialog")).toHaveTextContent(/380\.00.*190\.00.*190\.00/);
    await page.user.click(screen.getByTestId("button-sp-confirm-split"));
    const link = await screen.findByTestId("link-sp-monthly-close-journal");
    expect(link).toHaveTextContent("JV-77");
    expect(link).toHaveAttribute("href", "/voucher-detail/77");
    expect(page.sent("POST", CLOSE)).toEqual([
      expect.objectContaining({ periodMonth: MONTH, confirmation: "FINALIZE SP PROFIT SPLIT" }),
    ]);
  });

  it("shows why the server refused the split", async () => {
    const page = open({ api: (api) => api.post(CLOSE, respond(409, { message: "Accounts are not mapped" })) });
    const split = await screen.findByTestId("button-sp-split-selected-month");
    await waitFor(() => expect(split).toBeEnabled());
    await page.user.click(split);
    await page.user.click(await screen.findByTestId("button-sp-confirm-split"));
    expect((await screen.findAllByText("Accounts are not mapped")).length).toBeGreaterThan(0);
    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  });

  it("warns about a split month whose journal cannot be verified", async () => {
    open({
      api: (api) =>
        api.get(READY, {
          ready: false,
          alreadyClosed: true,
          journalVerified: false,
          voucher: { id: 8, voucherNumber: "" },
        }),
    });
    expect(await screen.findByText("This month has already been split.")).toBeInTheDocument();
    expect(screen.getByTestId("sp-close-missing-journal")).toBeInTheDocument();
    expect(screen.getByTestId("link-sp-monthly-close-journal")).toHaveTextContent("#8");
    expect(screen.getByTestId("button-sp-split-selected-month")).toBeDisabled();
  });

  it("says why readiness could not be read, and offers no split to a view-only user", async () => {
    open({ role: "View Only", api: (api) => api.get(READY, respond(403, { message: "Not allowed here" })) });
    expect(await screen.findByText(/Not allowed here/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-sp-split-selected-month")).toBeNull();
  });
});

describe("the sales form", () => {
  let downloads: ReturnType<typeof captureDownloads>;
  beforeEach(() => (downloads = captureDownloads()));
  afterEach(() => downloads.restore());
  const FORM = "/api/sp/sales-form/export";
  const FORM_V2 = "/api/sp/sales-form/export-v2";
  const file = () => respond(200, workbookBytes(), { "Content-Type": "application/octet-stream" });

  it("exports the chosen location, account and dates", async () => {
    const page = open({ api: (api) => api.get(FORM, file).get(FORM_V2, file) });
    await page.user.click(screen.getByTestId("tab-sp-salesform"));
    fill(await screen.findByTestId("input-sp-export-from"), "2026-01-01");
    fill("input-sp-export-to", "2026-01-15");
    await choose(page, "select-sp-export-location-trigger", "Warehouse");
    await choose(page, "select-sp-export-cash-account", /Petty/);
    await page.user.click(screen.getByTestId("button-sp-export-sales-form"));
    expect(await screen.findByText("Sales form exported")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-sp-export-sales-form-v2"));
    expect(await screen.findByText("System sales form exported")).toBeInTheDocument();
    expect(Object.fromEntries(page.api.callsTo("GET", FORM)[0].query)).toEqual({
      fromDate: "2026-01-01",
      toDate: "2026-01-15",
      locationId: "5",
    });
    expect(Object.fromEntries(page.api.callsTo("GET", FORM_V2)[0].query)).toEqual({
      fromDate: "2026-01-01",
      toDate: "2026-01-15",
      locationId: "5",
      cashAccountId: "9",
    });
    expect(downloads.files).toHaveLength(2);
  });

  it("needs both dates, and says why an export failed", async () => {
    const no = respond(400, { message: "No sales in range" });
    const page = open({ api: (api) => api.get(FORM, no).get(FORM_V2, no) });
    await page.user.click(screen.getByTestId("tab-sp-salesform"));
    for (const button of ["button-sp-export-sales-form", "button-sp-export-sales-form-v2"]) {
      await page.user.click(await screen.findByTestId(button));
      expect(await screen.findByText(/No sales in range/)).toBeInTheDocument();
    }
    fill("input-sp-export-to", "");
    expect(screen.getByTestId("button-sp-export-sales-form")).toBeDisabled();
    expect(screen.getByTestId("button-sp-export-sales-form-v2")).toBeDisabled();
    expect(downloads.files).toHaveLength(0);
  });
});
