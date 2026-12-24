/** ERP Payroll, Advances + Deductions tab: advances, their repayments, and worker deductions. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { answer, choose, fill } from "../pageControls";
import { respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { openPayroll } from "./payrollPage";

function advance(id: number, employeeId: number, fields: Record<string, unknown> = {}) {
  return {
    id,
    companyId: 1,
    employeeId,
    employeeCode: "WIL",
    employeeName: employeeId === 4 ? "Will Wade" : "Zoe Zulu",
    advanceDate: "2026-03-01",
    amount: "100.00",
    remainingBalance: "40.00",
    fullyPaid: false,
    isOpeningBalance: false,
    voucherId: 900 + id,
    notes: null,
    createdAt: "2026-03-01T08:00:00.000Z",
    ...fields,
  };
}
const deduction = (id: number, fields: Record<string, unknown> = {}) => ({
  id,
  workerId: 4,
  workerName: "Will Wade",
  deductionDate: "2026-03-02",
  reason: "Uniform",
  amount: "7.50",
  applied: false,
  ...fields,
});

async function openAdvances(tab: "Advances" | "Repayments" | "Worker Deductions", options: RenderPageOptions = {}) {
  const page = openPayroll("advances", {
    ...options,
    api: (api) => {
      api.get("/api/salary-advances", [
        advance(1, 4, { notes: "School" }),
        advance(2, 5, { amount: "30.00", remainingBalance: "30.00", isOpeningBalance: true }),
        advance(3, 5, { amount: "20.00", remainingBalance: "0.00", fullyPaid: true }),
      ]);
      api.get("/api/salary-advance-deductions", [
        {
          id: 1,
          workerName: "Will Wade",
          employeeId: 4,
          payrollMonth: "2026-03",
          deductionAmount: "60.00",
          advanceRemaining: "40.00",
          createdAt: "2026-03-31T10:00:00.000Z",
        },
      ]);
      api.get("/api/payroll/worker-deductions", [
        deduction(1),
        deduction(2, { applied: true, reason: null, workerName: "", workerId: 5 }),
      ]);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByRole("tab", { name: tab }));
  return page;
}
const rowOf = (text: string) => {
  const row = screen.getAllByText(text)[0].closest("tr");
  if (!row) throw new Error(`No row for ${text}`);
  return row;
};

describe("advances", () => {
  it("shows the totals, the open advances, and the settled ones on request", async () => {
    const page = await openAdvances("Advances");
    expect(screen.getByText("Total Given").parentElement).toHaveTextContent("$ 150");
    // Outstanding ignores what is already repaid.
    expect(screen.getAllByText("Outstanding")[0].parentElement).toHaveTextContent("$ 70");
    expect(screen.getByText("Active Advances").parentElement).toHaveTextContent("2");
    expect(rowOf("Will Wade")).toHaveTextContent("$ 100$ 40AdvanceOutstandingSchool");
    expect(rowOf("Zoe Zulu")).toHaveTextContent("Opening Balance");
    await page.user.click(screen.getByTestId("button-toggle-paid-advances"));
    // A settled advance takes no more repayments.
    expect(screen.getByTestId("button-delete-advance-3")).toBeInTheDocument();
    expect(screen.queryByTestId("button-repay-advance-3")).toBeNull();
    await choose(page, "select-worker-filter", "Zoe Zulu");
    expect(screen.queryByTestId("button-delete-advance-1")).toBeNull();
    await choose(page, "select-status-filter", "Fully Paid");
    expect(screen.getByText("No outstanding advances")).toBeInTheDocument();
    await choose(page, "select-status-filter", "Outstanding");
    expect(screen.queryByTestId("button-toggle-paid-advances")).toBeNull();
  });

  it("requires a cash account unless it is an opening balance", async () => {
    const page = await openAdvances("Advances");
    await page.user.click(screen.getByTestId("button-create-advance"));
    await page.user.click(screen.getByTestId("button-save-advance"));
    expect(await screen.findByText("Employee is required")).toBeInTheDocument();
    await choose(page, "select-advance-worker", /Will Wade/);
    fill("input-advance-amount", "45.5");
    fill("input-advance-date", "2026-03-05");
    await page.user.click(screen.getByTestId("button-save-advance"));
    expect(await screen.findByText("Cash account is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await choose(page, "select-advance-cash", "Till");
    fill("textarea-advance-notes", "Fees");
    await page.user.click(screen.getByTestId("button-save-advance"));
    expect(await screen.findByText("Salary advance created successfully")).toBeInTheDocument();
    expect(page.sent("POST", "/api/salary-advances")).toEqual([
      {
        clientRequestId: expect.any(String),
        employeeId: 4,
        amount: "45.5",
        advanceDate: "2026-03-05",
        cashAccountId: 40,
        notes: "Fees",
        isOpeningBalance: false,
      },
    ]);
  });

  it("records an opening balance without touching cash, and reports a refusal", async () => {
    const page = await openAdvances("Advances", {
      api: (api) => api.post("/api/salary-advances", respond(400, { message: "Worker is inactive" })),
    });
    await page.user.click(screen.getByTestId("button-create-advance"));
    await choose(page, "select-advance-worker", /Zoe Zulu/);
    fill("input-advance-amount", "12");
    await page.user.click(screen.getByRole("checkbox", { name: "Opening Balance" }));
    expect(screen.queryByTestId("select-advance-cash")).toBeNull();
    await page.user.click(screen.getByTestId("button-save-advance"));
    expect(await screen.findByText("Worker is inactive")).toBeInTheDocument();
    const [body] = page.sent("POST", "/api/salary-advances");
    expect(body).toMatchObject({ employeeId: 5, amount: "12", isOpeningBalance: true });
    expect(body).not.toHaveProperty("cashAccountId");
  });

  it("records a repayment, starting from what is still owed", async () => {
    let refuse = true;
    const page = await openAdvances("Advances", {
      api: (api) =>
        api.post("/api/salary-advances/1/deduction", () =>
          refuse ? respond(400, { message: "Too much" }) : { id: 1 }
        ),
    });
    await page.user.click(screen.getByTestId("button-repay-advance-1"));
    expect(await screen.findByTestId("input-repayment-amount")).toHaveValue("40.00");
    fill("input-repayment-amount", "15");
    fill("input-repayment-month", "2026-04");
    await page.user.click(screen.getByTestId("button-save-repayment"));
    expect(await screen.findByText("Too much")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-save-repayment"));
    expect(await screen.findByText("Deduction recorded successfully")).toBeInTheDocument();
    expect(page.sent("POST", "/api/salary-advances/1/deduction")[1]).toEqual({
      deductionAmount: "15",
      payrollMonth: "2026-04",
    });
  });

  it("deletes an advance only after confirmation", async () => {
    const page = await openAdvances("Advances");
    await page.user.click(screen.getByTestId("button-delete-advance-1"));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-advance-1"));
    await answer(page, /confirm/i);
    expect(await screen.findByText("Salary advance deleted")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", "/api/salary-advances/1")).toHaveLength(1);
  });

  it("moves an advance to the right worker, keeping its amount", async () => {
    let refuse = true;
    const page = await openAdvances("Advances", {
      api: (api) =>
        api.patch("/api/salary-advances/1/worker", () =>
          refuse ? respond(409, { message: "The period is closed" }) : { id: 1 }
        ),
    });
    await page.user.click(screen.getByTestId("button-reassign-advance-1"));
    expect(await screen.findByText(/Reassign \$ 100 from Will Wade/)).toBeInTheDocument();
    expect(screen.getByTestId("button-confirm-reassign-advance")).toBeDisabled();
    await choose(page, "select-reassign-advance-worker", "ZOE - Zoe Zulu");
    await page.user.click(screen.getByTestId("button-confirm-reassign-advance"));
    expect(await screen.findByText("The period is closed")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-confirm-reassign-advance"));
    expect(await screen.findByText("Advance updated")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/salary-advances/1/worker")[1]).toEqual({ employeeId: 5 });
  });

  it("offers a view-only user no changes, and an accountant no reassignment", async () => {
    const page = await openAdvances("Advances", { role: "View Only" });
    for (const id of [
      "button-create-advance",
      "button-repay-advance-1",
      "button-delete-advance-1",
      "button-reassign-advance-1",
    ])
      expect(screen.queryByTestId(id)).toBeNull();
    page.unmount();
    await openAdvances("Advances", { role: "Accountant" });
    expect(screen.getByTestId("button-repay-advance-1")).toBeInTheDocument();
    expect(screen.queryByTestId("button-reassign-advance-1")).toBeNull();
  });
});

describe("repayments", () => {
  it("lists each repayment with what was left afterwards", async () => {
    await openAdvances("Repayments");
    expect(rowOf("Will Wade")).toHaveTextContent("Will Wade2026-03$ 60$ 4031/03/2026");
  });

  it("says when there are none", async () => {
    await openAdvances("Repayments", { api: (api) => api.get("/api/salary-advance-deductions", []) });
    expect(screen.getByText("No repayments recorded yet")).toBeInTheDocument();
  });
});

describe("worker deductions", () => {
  const remove = async (page: RenderedPage) => {
    await page.user.click(screen.getByTestId("button-delete-deduction-1"));
    expect(await screen.findByText("Delete this deduction of $ 7.50 for Will Wade?")).toBeInTheDocument();
    await answer(page, /confirm/i);
  };

  it("adds one and deletes one", async () => {
    const page = await openAdvances("Worker Deductions");
    expect(rowOf("Uniform")).toHaveTextContent("$ 7.50Pending");
    expect(rowOf("Worker #5")).toHaveTextContent("Paid");
    await page.user.click(screen.getByTestId("button-add-worker-deduction"));
    const save = await screen.findByTestId("button-save-deduction");
    await choose(page, "select-deduction-worker", "Zoe Zulu");
    fill("input-deduction-amount", "3.25");
    fill("input-deduction-date", "2026-03-09");
    await waitFor(() => expect(save).toBeEnabled());
    fill("input-deduction-amount", "0");
    await waitFor(() => expect(save).toBeDisabled());
    fill("input-deduction-amount", "3.25");
    await waitFor(() => expect(save).toBeEnabled());
    await page.user.click(save);
    expect(await screen.findByText("Worker deduction recorded successfully.")).toBeInTheDocument();
    await remove(page);
    expect(await screen.findByText("Worker deduction deleted.")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/payroll/workers/5/deductions",
        body: { amount: "3.25", reason: null, deductionDate: "2026-03-09" },
      },
      { method: "DELETE", path: "/api/payroll/workers/4/deductions/1", body: undefined },
    ]);
  });

  it("reports refused changes", async () => {
    const page = await openAdvances("Worker Deductions", {
      api: (api) => {
        api.post("/api/payroll/workers/5/deductions", respond(400, { message: "Cannot add" }));
        api.delete("/api/payroll/workers/4/deductions/1", respond(400, { message: "Already applied" }));
      },
    });
    await page.user.click(screen.getByTestId("button-add-worker-deduction"));
    await choose(page, "select-deduction-worker", "Zoe Zulu");
    fill("input-deduction-amount", "3");
    await waitFor(() => expect(screen.getByTestId("button-save-deduction")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-deduction"));
    expect(await screen.findByText("Cannot add")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-deduction"));
    await answer(page, /discard/i);
    await remove(page);
    expect(await screen.findByText("Already applied")).toBeInTheDocument();
  });

  it("pages a long list", async () => {
    const many = Array.from({ length: 101 }, (_, index) => deduction(index + 1, { reason: `Reason ${index + 1}` }));
    const page = await openAdvances("Worker Deductions", {
      api: (api) => api.get("/api/payroll/worker-deductions", many),
    });
    const panel = within(screen.getByRole("tabpanel", { name: "Worker Deductions" }));
    expect(panel.getByText("101 deductions · Page 1 / 2")).toBeInTheDocument();
    expect(panel.queryByText("Reason 101")).toBeNull();
    await page.user.click(panel.getByRole("button", { name: "Next" }));
    expect(panel.getByText("Reason 101")).toBeInTheDocument();
    expect(panel.queryByText("Reason 100")).toBeNull();
    await page.user.click(panel.getByRole("button", { name: "Previous" }));
    expect(panel.getByText("Reason 1")).toBeInTheDocument();
  });

  it("refuses to show a list the server cut short", async () => {
    await openAdvances("Worker Deductions", {
      api: (api) => api.get("/api/payroll/worker-deductions", respond(200, [deduction(1)], { "X-Has-More": "true" })),
    });
    expect(await screen.findByText("Complete worker deductions are unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Uniform")).toBeNull();
  });
});
