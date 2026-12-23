/**
 * Production Bonus History: the last 30 production days of saved bonus awards,
 * per-currency accepted / unpaid / paid / pending totals, a worker statement
 * and status filter, and the formatted Excel workbook built from the same
 * filtered rows.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductionTargetBonusHistoryRow } from "@shared/productionTargetBonusReporting";
import { readFromBuffer } from "@/lib/excelHelper";
import { ProductionBonusHistoryPanel } from "@/pages/factory/productiontargets/ProductionBonusHistoryPanel";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE, choose } from "../invoices/factoryTestKit";
import { pinClock } from "./productionTargetsPage";

const REPORT = "/api/factory/production-target-bonuses/report";
const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn<(file: Blob, name: string) => void>() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

function award(id: number, extra: Partial<ProductionTargetBonusHistoryRow>): ProductionTargetBonusHistoryRow {
  return {
    id,
    companyId: 1,
    workerId: 1,
    workerNameSnapshot: "Ali",
    workerCodeSnapshot: "W1",
    productionDate: "2026-11-02",
    currency: "USD",
    targetBales: 10,
    creditedBales: 13,
    excessBales: 3,
    bonusPerExtraBale: "2.5",
    amount: "7.50",
    status: "APPROVED",
    approvedAt: "2026-11-03T08:00:00Z",
    postedAt: null,
    paymentVoucherId: null,
    paymentVoucherNumber: null,
    paymentAccountNameSnapshot: null,
    productionSnapshotId: null,
    ...extra,
  };
}

const awards = [
  award(1, {}),
  award(2, {
    productionDate: "2026-11-03",
    creditedBales: 12,
    excessBales: 2,
    amount: "5.00",
    status: "POSTED",
    postedAt: "2026-11-04T08:00:00Z",
    paymentVoucherId: 77,
    paymentVoucherNumber: "PV-0077",
    paymentAccountNameSnapshot: "Cash USD",
  }),
  award(3, {
    workerId: 2,
    workerNameSnapshot: "Bea",
    workerCodeSnapshot: null,
    productionDate: "2026-11-04",
    targetBales: 8,
    creditedBales: 11,
    bonusPerExtraBale: "2",
    amount: "6.00",
    status: "PENDING",
    approvedAt: null,
  }),
];

function mount(api?: RenderPageOptions["api"]): RenderedPage {
  return renderPage(<ProductionBonusHistoryPanel />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get(REPORT, { start: "2026-10-20", end: "2026-11-18", rows: awards, generatedAt: "2026-11-18T09:00:00Z" });
      api?.(fake);
    },
  });
}

const summary = (title: string) => screen.getByText(title).nextElementSibling?.textContent;
const awardRows = () =>
  within(screen.getAllByRole("table")[0])
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    );

describe("Production bonus history", () => {
  it("loads the last 30 days and totals accepted, unpaid, paid and pending per currency", async () => {
    const page = mount();
    await screen.findByText("Accepted · USD");
    expect(page.api.callsTo("GET", REPORT)[0].query.toString()).toBe("start=2026-10-20&end=2026-11-18");
    expect(summary("Accepted · USD")).toBe("12.50 USD");
    expect(summary("Approved · unpaid · USD")).toBe("7.50 USD");
    expect(summary("Posted · paid · USD")).toBe("5.00 USD");
    expect(summary("Pending proposal · USD")).toBe("6.00 USD");
    expect(awardRows()).toEqual([
      ["2026-11-02", "Ali", "10", "13", "3", "2.5 USD", "7.50 USD", "APPROVED", "—", "—"],
      ["2026-11-03", "Ali", "10", "12", "2", "2.5 USD", "5.00 USD", "POSTED", "Cash USD", "PV-0077"],
      ["2026-11-04", "Bea", "8", "11", "3", "2 USD", "6.00 USD", "PENDING", "—", "—"],
    ]);
    const statements = within(screen.getAllByRole("table")[1]).getAllByRole("row").slice(1);
    expect(statements.map((row) => row.textContent)).toEqual([
      "AliUSD12.50 USD7.50 USD5.00 USD0.00 USD",
      "BeaUSD0.00 USD0.00 USD0.00 USD6.00 USD",
    ]);
  });

  it("narrows to one worker's statement and one status", async () => {
    const page = mount();
    await screen.findByText("Accepted · USD");
    await choose(page, screen.getByTestId("bonus-report-worker"), "Ali");
    expect(awardRows().map((row) => row[0])).toEqual(["2026-11-02", "2026-11-03"]);
    await choose(page, screen.getByTestId("bonus-report-status"), "PENDING");
    expect(screen.getByText("No production bonus awards match these dates and filters.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export formatted Excel" })).toBeDisabled();
  });

  it("refuses dates out of order and asks for nothing", async () => {
    const page = mount();
    await screen.findByText("Accepted · USD");
    fireEvent.change(screen.getByTestId("bonus-report-to"), { target: { value: "2026-10-01" } });
    expect(screen.getByText("Select valid dates in order, up to 366 days.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled();
    expect(page.api.callsTo("GET", REPORT)).toHaveLength(1);
  });

  it("shows the server's message when the history fails", async () => {
    mount((api) => api.get(REPORT, respond(500, { message: "Bonus ledger offline" })));
    expect(await screen.findByText("Bonus ledger offline")).toBeInTheDocument();
  });

  it("exports the filtered awards and each worker's totals", async () => {
    const page = mount();
    await screen.findByText("Accepted · USD");
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(page.api.callsTo("GET", REPORT)).toHaveLength(2));
    await page.user.click(screen.getByRole("button", { name: "Export formatted Excel" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    const workbook = await readFromBuffer(await downloadBlob.mock.calls[0][0].arrayBuffer());
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Bonus Overview",
      "Worker Bonus Totals",
      "Bonus History",
      "Worker Statements",
    ]);
    const totals: unknown[][] = [];
    defined(workbook.getWorksheet("Worker Bonus Totals"), "...k.getWorksheet('Worker Bonus Totals')").eachRow(
      (row, number) => {
        if (number > 5 && number < 8) totals.push((row.values as unknown[]).slice(1));
      }
    );
    expect(totals).toEqual([
      ["Ali", "W1", 1, "USD", 12.5, 7.5, 5, 0, 0, 2, 1],
      ["Bea", "", 2, "USD", 0, 0, 0, 6, 0, 1, 0],
    ]);
    expect(await screen.findByText("Production bonus history exported")).toBeInTheDocument();
  });
});

it("moves both bonus report dates together", async () => {
  mount();
  await screen.findByText("Accepted · USD");
  fireEvent.click(screen.getByTestId("button-prev-day"));
  expect(screen.getByTestId("bonus-report-from")).not.toHaveValue("2026-10-20");
  expect(screen.getByTestId("bonus-report-to")).not.toHaveValue("2026-11-18");
  fireEvent.click(screen.getByTestId("button-next-day"));
  expect(screen.getByTestId("bonus-report-from")).toHaveValue("2026-10-20");
  expect(screen.getByTestId("bonus-report-to")).toHaveValue("2026-11-18");
});
