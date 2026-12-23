/** The production bonus of one payroll: reading the suggestions, deciding them, and when they are locked. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { MAY, openPayroll, payroll, PAYROLLS, press } from "./payrollWorld";

const DETAILS = "/api/factory/payroll/1/production-bonuses";
const DECISION = `${DETAILS}/decision`;
const allocation = (allocationId: number, decisionStatus: string, memberCount = 2) => ({
  allocationId,
  runId: 50 + allocationId,
  productionDate: "2026-05-04",
  positionId: 3,
  positionName: "Press 1",
  targetBales: 40,
  actualBales: 46,
  extraBales: 6,
  rate: 2.5,
  bonusPool: 15,
  memberCount,
  workerId: 11,
  workerName: "Worker 1",
  amount: 7.5,
  decisionStatus,
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
});
const details = (...allocations: ReturnType<typeof allocation>[]) => {
  const count = (status: string) => allocations.filter((entry) => entry.decisionStatus === status).length;
  const [pendingCount, approvedCount, rejectedCount] = [count("PENDING"), count("APPROVED"), count("REJECTED")];
  return {
    totals: {
      approved: 7.5 * approvedCount,
      pending: 7.5 * pendingCount,
      rejected: 7.5 * rejectedCount,
      totalSuggested: 7.5 * allocations.length,
      pendingCount,
      approvedCount,
      rejectedCount,
    },
    allocations,
  };
};
const open = async (api: RenderPageOptions["api"], status = "DRAFT", role = "Admin") => {
  const page = openPayroll({
    role,
    api: (fake) => {
      fake.get(PAYROLLS, [payroll(1, status, { pendingProductionBonus: "7.50" })]);
      api?.(fake);
    },
  });
  await press(page, `group-${MAY}`);
  await press(page, "button-review-production-bonus-1");
  return page;
};

describe("production bonus", () => {
  it("holds the payment, and reaches the review from the pending amount", async () => {
    const page = await open((api) => api.get(DETAILS, details(allocation(1, "PENDING"))));
    expect(await screen.findByTestId("production-bonus-panel")).toHaveTextContent("Team pool $15.00 ÷ 2 workers");
    await page.user.keyboard("{Escape}");
    expect(screen.queryByTestId("button-pay-1")).not.toBeInTheDocument();
    await press(page, "button-pending-production-bonus-1");
    expect(await screen.findByTestId("production-bonus-panel")).toBeVisible();
  });

  it("approves or rejects one day, then refreshes the payroll", async () => {
    const page = await open((api) =>
      api
        .get(DETAILS, details(allocation(1, "PENDING"), allocation(2, "APPROVED", 1)))
        .post(DECISION, respond(409, { message: "Payroll is no longer a draft" }))
    );
    expect(await screen.findByTestId("button-approve-production-bonus-2")).toBeDisabled();
    await press(page, "button-approve-production-bonus-1");
    expect(await screen.findByText("Payroll is no longer a draft")).toBeInTheDocument();
    const loads = page.api.callsTo("GET", PAYROLLS).length;
    page.api
      .post(DECISION, { details: details(), otherBonus: 0, totalBonus: 7.5, netSalary: 207.5, affected: 1 })
      .get(DETAILS, details(allocation(1, "APPROVED"), allocation(2, "APPROVED", 1)));
    await press(page, "button-approve-production-bonus-1");
    expect(await screen.findByText("Production bonus approved")).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", PAYROLLS).length).toBeGreaterThan(loads));
    await press(page, "button-reject-production-bonus-2");
    await screen.findByText("Production bonus rejected");
    expect(page.sent("POST", DECISION).slice(1)).toEqual([
      { decision: "APPROVED", items: [{ runId: 51, workerId: 11 }], all: false },
      { decision: "REJECTED", items: [{ runId: 52, workerId: 11 }], all: false },
    ]);
  });

  it.each([
    ["approve", "APPROVED"],
    ["reject", "REJECTED"],
  ])("can %s every pending day at once", async (name, decision) => {
    const page = await open((api) =>
      api
        .get(DETAILS, details(allocation(1, "PENDING"), allocation(2, "REJECTED")))
        .post(DECISION, { details: details(), otherBonus: 0, totalBonus: 0, netSalary: 200, affected: 1 })
    );
    await press(page, `button-${name}-all-production-bonuses`);
    await waitFor(() => expect(page.sent("POST", DECISION)).toEqual([{ decision, items: [], all: true }]));
  });

  it("locks the decisions once the payroll has left draft", async () => {
    await open((api) => api.get(DETAILS, details(allocation(1, "PENDING"))), "APPROVED");
    expect(await screen.findByText(/^Production bonus decisions are locked/)).toBeVisible();
    expect(screen.queryByTestId("button-approve-production-bonus-1")).not.toBeInTheDocument();
  });

  it("says when there was no bonus, and when it cannot be read", async () => {
    const page = await open((api) => api.get(DETAILS, respond(404, { message: "Payroll record not found" })));
    expect(await screen.findByText("Payroll record not found")).toBeVisible();
    page.api.get(DETAILS, details());
    await page.user.keyboard("{Escape}");
    await press(page, "button-review-production-bonus-1");
    expect(await screen.findByText(/^No production bonus was generated/)).toBeVisible();
  });
});
