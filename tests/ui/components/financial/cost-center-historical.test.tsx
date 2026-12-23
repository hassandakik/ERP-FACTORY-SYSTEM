/** Assigning old expenses to cost centers: control totals, dry run, confirmed apply and the batch history. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CostCenterHistorical } from "@/components/financial/CostCenterHistorical";
import type { Preview, Reconciliation } from "@/components/financial/CostCenterHistoricalTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";
import { BASE, centers, expenseAccounts } from "./costCenterFixtures";

const H = `${BASE}/historical`;
const reconciliation = (over = 0): Reconciliation => ({
  kind: "VOUCHER_ENTRY",
  basis: "posted",
  sourceCount: 12,
  postedUsd: "900",
  allocatedUsd: "400",
  unallocatedUsd: "500",
  allocatedSources: 5,
  overallocatedSources: over,
  nativeCurrencies: [
    {
      currency: "CFA",
      sourceCount: 12,
      sourceNative: "540000",
      allocatedNative: "240000",
      unallocatedNative: "300000",
      overallocatedSources: over,
    },
  ],
});
const preview = (candidateCount: number): Preview => ({
  batchId: "b-7",
  status: "PREVIEW",
  candidateCount,
  sourceHash: "h",
  sourceNativeTotal: "6000",
  sourceUsdTotal: "10",
  allocatedNativeTotal: "3000",
  allocatedUsdTotal: "5",
  expiresInMinutes: 30,
  warning: "",
  rows: Array.from({ length: candidateCount }, (_, i) => ({
    sourceId: 60 + i,
    voucherId: i ? null : 3,
    voucherNumber: i ? null : "PV-3",
    sourceDate: "2026-06-02T00:00:00.000Z",
    accountName: "Fuel",
    sourceModule: "ERP",
    currency: "CFA",
    amountNative: "6000",
    amountUsd: "10",
    allocations: [
      { costCenterId: 1, amountNative: "1500", amountUsd: "2.5" },
      { costCenterId: 2, amountNative: "1500", amountUsd: "2.5" },
    ],
  })),
});

function renderHistorical(options: RenderPageOptions = {}) {
  return renderPage(<CostCenterHistorical baseUrl={BASE} centers={centers} />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get(`${BASE}/automation/accounts`, expenseAccounts);
      api.get(`${H}/reconciliation`, reconciliation());
      api.post(`${H}/preview`, preview(2));
      options.api?.(api);
    },
  });
}
const previewButton = () => screen.getByRole("button", { name: /Preview Historical Allocation/ });

describe("Control totals", () => {
  it("shows assigned and unassigned expense, and warns about over-assignment", async () => {
    const page = renderHistorical({ api: (api) => api.get(`${H}/reconciliation`, reconciliation(2)) });
    expect(await screen.findByText("300,000.00")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("2 source allocations exceed their USD book value");
    expect(screen.getByText("Overallocated: 2")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(page.api.callsTo("GET", `${H}/reconciliation`)).toHaveLength(2));
  });

  it("reports a failed load and offers no assignment to other roles", async () => {
    renderHistorical({
      role: "Accountant",
      api: (api) => api.get(`${H}/reconciliation`, respond(400, { message: "Window too long" })),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Window too long");
    expect(screen.queryByText("Manual Bulk Allocation")).not.toBeInTheDocument();
  });
});

describe("Assigning a batch", () => {
  it("previews exactly what was chosen, then applies that batch once", async () => {
    const page = renderHistorical({
      api: (api) => api.post(`${H}/:id/apply`, { sourceCount: 2, allocatedUsdTotal: "10" }),
    });
    expect(previewButton()).toBeDisabled();
    await pick(page, "Cost Center", "ADM — Office");
    await retype(page, screen.getByLabelText("Percent"), "30");
    await page.user.click(screen.getByRole("button", { name: "Add split" }));
    await pick(page, "Cost Center", "TRN — Transport", 1);
    await retype(page, screen.getAllByLabelText("Percent")[1], "80");
    expect(screen.getByText(/110.0000% assigned/)).toBeInTheDocument();
    expect(previewButton()).toBeDisabled();
    await retype(page, screen.getAllByLabelText("Percent")[1], "20.5");
    await page.user.click(screen.getByTestId("historical-cc-accounts"));
    await page.user.click(await screen.findByText("5010 — Fuel"));
    await page.user.keyboard("{Escape}");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-05-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-05-31" } });
    await retype(page, screen.getByLabelText(/Maximum entries/), "200");
    await retype(page, screen.getByLabelText("Required Audit Reason"), "May clean-up");
    await page.user.click(previewButton());
    expect(await screen.findByText("Dry Run — 2 Sources")).toBeInTheDocument();
    expect(screen.getByText("PV-3")).toBeInTheDocument();
    expect(screen.getByText("Daybook #61")).toBeInTheDocument();
    expect(page.sent("POST", `${H}/preview`)).toEqual([
      {
        sourceKind: "VOUCHER_ENTRY",
        fromDate: "2026-05-01",
        toDate: "2026-05-31",
        ledgerAccountIds: [40],
        limit: 200,
        reason: "May clean-up",
        splits: [
          { costCenterId: 1, percent: "30.0000" },
          { costCenterId: 2, percent: "20.5000" },
        ],
      },
    ]);
    await page.user.click(screen.getByRole("button", { name: "Confirm and apply batch" }));
    expect(await screen.findByText(/Applied 2 historical source allocations, USD 10.00/)).toBeInTheDocument();
    expect(page.sent("POST", `${H}/b-7/apply`)).toEqual([{ confirmation: "APPLY" }]);
    expect(screen.queryByRole("button", { name: "Confirm and apply batch" })).not.toBeInTheDocument();
  });

  it("drops the preview when anything changes, or when discarded, without applying", async () => {
    const page = renderHistorical();
    await pick(page, "Cost Center", "ADM — Office");
    await page.user.click(previewButton());
    await screen.findByText("Dry Run — 2 Sources");
    await retype(page, screen.getByLabelText("Percent"), "50");
    expect(screen.queryByText("Dry Run — 2 Sources")).not.toBeInTheDocument();
    await page.user.click(previewButton());
    await page.user.click(await screen.findByRole("button", { name: "Discard Preview" }));
    expect(screen.queryByText("Dry Run — 2 Sources")).not.toBeInTheDocument();
    await page.user.click(screen.getByTitle("Remove split"));
    expect(previewButton()).toBeDisabled();
    expect(page.writes().map((write) => write.path)).toEqual([`${H}/preview`, `${H}/preview`]);
  });

  it("cannot apply an empty preview, and explains a refused preview or apply", async () => {
    let reply: object = preview(0);
    const page = renderHistorical({
      api: (api) => {
        api.post(`${H}/preview`, () => reply);
        api.post(`${H}/:id/apply`, respond(409, { message: "Sources changed" }));
      },
    });
    await pick(page, "Cost Center", "ADM — Office");
    await page.user.click(previewButton());
    expect(await screen.findByRole("button", { name: "Confirm and apply batch" })).toBeDisabled();
    reply = respond(400, { message: "Too many sources" });
    await page.user.click(previewButton());
    expect(await screen.findByText("Too many sources")).toBeInTheDocument();
    reply = preview(1);
    await page.user.click(previewButton());
    await screen.findByText("Dry Run — 1 Sources");
    await page.user.click(screen.getByRole("button", { name: "Confirm and apply batch" }));
    expect(await screen.findByText("Batch rejected — nothing applied")).toBeInTheDocument();
    expect(screen.getByText("Sources changed")).toBeInTheDocument();
  });

  it("assigns standalone Factory expenses without a ledger filter", async () => {
    const page = renderHistorical({ appMode: "factory" });
    await pick(page, "Historical Source", "Standalone Factory expenses");
    expect(screen.queryByTestId("historical-cc-accounts")).not.toBeInTheDocument();
    await pick(page, "Cost Center", "ADM — Office");
    await page.user.click(previewButton());
    await screen.findByText("Dry Run — 2 Sources");
    expect(page.sent("POST", `${H}/preview`)[0]).toMatchObject({
      sourceKind: "FACTORY_DAYBOOK",
      ledgerAccountIds: null,
    });
  });
});

describe("Batch history", () => {
  const batch = (id: string, status: string, expiresAt: string, sourceKind: string) => ({
    id,
    status,
    sourceKind,
    candidateCount: 3,
    sourceUsdTotal: "30",
    createdAt: "2026-06-01T00:00:00.000Z",
    expiresAt,
    appliedAt: null,
    createdBy: "Boss",
    request: { fromDate: "2026-05-01", toDate: "2026-05-31", reason: `Reason ${id}` },
  });

  it("loads on request and marks an out-of-date preview as expired", async () => {
    const page = renderHistorical({
      api: (api) =>
        api.get(`${H}/batches`, {
          batches: [
            batch("a", "APPLIED", "2026-06-01T01:00:00.000Z", "VOUCHER_ENTRY"),
            batch("b", "PREVIEW", "2026-06-01T01:00:00.000Z", "FACTORY_DAYBOOK"),
            batch("c", "PREVIEW", "2027-06-01T01:00:00.000Z", "VOUCHER_ENTRY"),
          ],
        }),
    });
    expect(page.api.callsTo("GET", `${H}/batches`)).toHaveLength(0);
    await page.user.click(screen.getByRole("button", { name: /Show Recent Historical Batches/ }));
    expect(await screen.findByText("Reason a")).toBeInTheDocument();
    for (const status of ["APPLIED", "EXPIRED", "PREVIEW"]) expect(screen.getByText(status)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Hide Recent Historical Batches/ }));
    expect(screen.queryByText("Reason a")).not.toBeInTheDocument();
  });

  it("says when there are none", async () => {
    const page = renderHistorical({ api: (api) => api.get(`${H}/batches`, { batches: [] }) });
    await page.user.click(screen.getByRole("button", { name: /Show Recent Historical Batches/ }));
    expect(await screen.findByText("No historical batches saved.")).toBeInTheDocument();
  });
});
