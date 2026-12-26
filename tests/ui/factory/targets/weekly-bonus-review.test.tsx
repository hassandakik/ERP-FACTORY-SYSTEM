/**
 * Weekly flat bonus — eligibility and review: the week's credited bales and
 * proposed flat bonus per worker, why a worker is blocked or below target,
 * and an immutable approve / reject decision sent with the review token and
 * the exact proposed amount. Read-only users cannot decide.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductionBonusWeeklyPreviewPanel } from "@/pages/factory/productiontargets/ProductionBonusWeeklyPreviewPanel";
import type { PreviewResponse } from "@/pages/factory/productiontargets/ProductionBonusWeeklyPreviewTable";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const PREVIEW = "/api/factory/production-target-bonuses/weekly-preview";
const REVIEWS = "/api/factory/production-target-bonuses/weekly-reviews";

type Worker = PreviewResponse["workers"][number];
const proposal = (workerId: number, workerName: string, extra: Partial<Worker> = {}): Worker => ({
  workerId,
  workerName,
  targetBales: "60",
  creditedBales: 72,
  extraBales: "12",
  workedDays: 6,
  absentDays: 0,
  categories: [{ categoryKey: "bags", categoryLabel: "Bags", creditedBales: 72 }],
  dayBreakdown: [{ date: "2026-11-09", status: "Present", targetBales: "10", creditedBales: 12 }],
  reasons: [],
  blocked: false,
  exceedsTarget: true,
  eligible: true,
  proposedBonusUsd: "25.00",
  reviewToken: "tok-" + workerId,
  ...extra,
});

const preview: PreviewResponse = {
  calculationVersion: "production-target-weekly-flat-v1",
  currency: "USD",
  proposalOnly: true,
  canApprove: false,
  canPost: false,
  method: "weekly_flat",
  methodVersionId: 4,
  flatBonusUsd: "25.00",
  weekStart: "2026-11-09",
  weekEnd: "2026-11-15",
  completeWeek: true,
  globalIssues: [],
  totalCreditedBales: 182,
  totalProposedBonusUsd: "50.00",
  dayCount: 6,
  note: "Proposal only.",
  workers: [
    proposal(1, "Ali"),
    proposal(2, "Bea"),
    proposal(3, "Cid", {
      creditedBales: 38,
      extraBales: "0",
      exceedsTarget: false,
      eligible: false,
      proposedBonusUsd: "0.00",
      categories: [],
    }),
    proposal(4, "Dan", {
      blocked: true,
      eligible: false,
      reasons: ["UNFINALIZED_DAY"],
      proposedBonusUsd: "0.00",
      creditedBales: 0,
    }),
  ],
};

const recorded = {
  id: 70,
  workerId: 2,
  status: "approved" as const,
  amount: "25.00",
  reviewedBy: "Owner",
  reviewedAt: "2026-11-16T08:00:00Z",
  methodVersionId: 4,
  snapshotHash: "h",
  snapshot: { workerName: "Bea", targetBales: "60", creditedBales: 72 },
};

function mount(options: Partial<RenderPageOptions> = {}): RenderedPage {
  const { api, ...rest } = options;
  return renderPage(<ProductionBonusWeeklyPreviewPanel initialDate="2026-11-11" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(PREVIEW, preview).get(REVIEWS, { weekStart: "2026-11-09", reviews: [recorded] });
      fake.post(`${REVIEWS}/decide`, { replayed: false });
      api?.(fake);
    },
  });
}

const cells = (name: string) =>
  within(screen.getByText(name, { selector: "p.font-medium" }).closest("tr") as HTMLElement)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

describe("Weekly flat bonus review", () => {
  it("shows the week's totals and each worker's target, credit, extra and proposal", async () => {
    const page = mount();
    await screen.findByText("Ali", { selector: "p.font-medium" });
    expect(page.api.callsTo("GET", PREVIEW)[0].query.toString()).toBe("weekOf=2026-11-11");
    expect(
      defined(screen.getByText("2026-11-09 to 2026-11-15").parentElement, "...6-11-09 to 2026-11-15').parentElement")
        .textContent
    ).toBe(
      "2026-11-09 to 2026-11-156 saved production days182 credited bales1 eligible workersUSD 50.00 proposedPreview · not payable"
    );
    expect(
      screen.getByText(/Selected method: Weekly flat bonus · USD 25.00 per eligible worker per week/)
    ).toBeInTheDocument();
    expect(cells("Ali").slice(1)).toEqual(["60", "72", "12", "25.00", "Exceeds target · proposalRejectApprove"]);
    expect(cells("Bea")[5]).toMatch(/^Approved · see PaymentsOwner · /);
    expect(cells("Cid")[5]).toBe("Target not exceeded");
    expect(cells("Dan")[5]).toBe("Blockeda day is not finalized");
    expect(screen.getByText(/1 immutable weekly review\(s\) recorded for this week/)).toBeInTheDocument();
  });

  it("approves a worker's week with the token and the proposed amount", async () => {
    const page = mount();
    const row = (await screen.findByText("Ali", { selector: "p.font-medium" })).closest("tr") as HTMLElement;
    await page.user.click(within(row).getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirm weekly bonus approval" });
    expect(within(dialog).getByText(/Ali · week of 2026-11-09 · USD 25.00/)).toBeInTheDocument();
    await page.user.type(within(dialog).getByLabelText("Weekly flat bonus review note"), "Good week");
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm decision" }));

    await waitFor(() =>
      expect(page.sent("POST", `${REVIEWS}/decide`)).toEqual([
        {
          weekStart: "2026-11-09",
          workerId: 1,
          decision: "approved",
          expectedAmount: "25.00",
          reviewToken: "tok-1",
          confirm: true,
          note: "Good week",
        },
      ])
    );
    expect(await screen.findByText("Weekly bonus reviewed")).toBeInTheDocument();
  });

  it("rejects a worker's week and reports a refused decision", async () => {
    const page = mount({ api: (api) => api.post(`${REVIEWS}/decide`, respond(409, { message: "Evidence changed" })) });
    const row = (await screen.findByText("Ali", { selector: "p.font-medium" })).closest("tr") as HTMLElement;
    await page.user.click(within(row).getByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirm weekly bonus rejection" });
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText("Evidence changed")).toBeInTheDocument();
    expect(page.sent("POST", `${REVIEWS}/decide`)[0]).toMatchObject({ decision: "rejected", workerId: 1, note: "" });
  });

  it("blocks the week's amounts on global issues and hides decisions from a read-only user", async () => {
    const page = mount({
      role: "View Only",
      api: (api) => api.get(PREVIEW, { ...preview, globalIssues: ["WEEK_NOT_FINISHED"], method: "per_extra_bale" }),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Weekly amounts are blocked: the week is not finished.");
    expect(screen.getByText(/Selected method: Per extra bale \(existing\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("asks for another week, refuses an invalid date, and shows load errors", async () => {
    const page = mount({ api: (api) => api.get(REVIEWS, respond(500, { message: "Reviews unavailable" })) });
    expect(await screen.findByText("Reviews unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Weekly flat bonus preview date"), { target: { value: "2026-11-03" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", PREVIEW).map((call) => call.query.get("weekOf"))).toContain("2026-11-03")
    );
    fireEvent.change(screen.getByLabelText("Weekly flat bonus preview date"), { target: { value: "" } });
    expect(screen.getByText("Choose a valid date.")).toBeInTheDocument();

    page.api.get(PREVIEW, respond(500, { message: "Evidence store offline" }));
    fireEvent.change(screen.getByLabelText("Weekly flat bonus preview date"), { target: { value: "2026-10-20" } });
    expect(await screen.findByText("Evidence store offline")).toBeInTheDocument();
  });
});
