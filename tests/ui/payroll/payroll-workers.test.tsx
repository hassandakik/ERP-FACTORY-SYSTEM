/** ERP Payroll, Workers tab: choosing who is paid, posting the payment, worker records, groups and deductions. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { answer, choose, fill, menu } from "../pageControls";
import { respond, type RenderedPage } from "../pageHarness";
import { cancelAndDiscard, openPayroll, openWorkers, PEOPLE } from "./payrollPage";

const clientRequestId = expect.any(String);
const row = (id: number) => screen.getByTestId(`card-worker-${id}`);
const section = (name: string) => {
  const found = screen.getByRole("heading", { name }).closest("section");
  if (!found) throw new Error(`No ${name} section`);
  return within(found);
};

describe("the worker list", () => {
  it("separates groups from ungrouped workers, and filters by name and status", async () => {
    const page = await openWorkers();
    expect(section("Yard").getByTestId("card-worker-4")).toHaveTextContent("Will WadeWILActive$ 60");
    expect(section("Ungrouped Workers").getByTestId("card-worker-6")).toHaveTextContent("Inactive");
    // Employees never appear among the workers.
    expect(screen.queryByTestId("card-worker-1")).toBeNull();
    await page.user.click(screen.getByTestId("button-worker-filter-inactive"));
    expect(screen.queryByTestId("card-worker-4")).toBeNull();
    expect(row(6)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-worker-filter-active"));
    fill("input-search-workers", "yard");
    expect(row(4)).toBeInTheDocument();
    expect(screen.queryByTestId("card-worker-5")).toBeNull();
    fill("input-search-workers", "nobody");
    expect(screen.getByText("No matching workers")).toBeInTheDocument();
  });

  it("invites the first worker, and leaves a view-only user without actions", async () => {
    const page = openPayroll("workers", { api: (api) => api.get("/api/employees", PEOPLE.slice(0, 3)) });
    // The toolbar and the empty list both offer it; this is the empty list's own button.
    const addButtons = await screen.findAllByRole("button", { name: "Add Worker" });
    expect(addButtons).toHaveLength(2);
    await page.user.click(addButtons[1]);
    expect(screen.getByTestId("dialog-new-worker")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-new-worker"));
    page.unmount();
    await openWorkers({ role: "View Only" });
    for (const id of [
      "button-bulk-payment",
      "button-create-worker",
      "button-actions-worker-4",
      "button-delete-group-8",
    ])
      expect(screen.queryByTestId(id)).toBeNull();
  });
});

describe("paying workers", () => {
  async function pay(page: RenderedPage) {
    await page.user.click(screen.getByTestId("button-bulk-payment"));
    await screen.findByTestId("dialog-bulk-payment");
    await choose(page, "select-bulk-account-type", "Cash Account");
    await choose(page, "select-bulk-account", "Till");
    fill("input-bulk-date", "2026-03-31");
  }

  it("posts the salary of each selected worker, or the amount typed instead", async () => {
    const page = await openWorkers();
    expect(screen.getByTestId("button-bulk-payment")).toBeDisabled();
    await page.user.click(within(row(4)).getByRole("checkbox"));
    await page.user.click(within(row(5)).getByRole("checkbox"));
    fill("input-amount-4", "55.25");
    expect(screen.getByText("2 workers ready for payment")).toBeInTheDocument();
    expect(screen.getByText("$ 135.75 total")).toBeInTheDocument();
    await pay(page);
    const dialog = screen.getByTestId("dialog-bulk-payment");
    expect(dialog).toHaveTextContent("Will Wade (WIL)$ 55.25");
    expect(dialog).toHaveTextContent("Total$ 135.75");
    fill("input-bulk-notes", "March");
    await page.user.click(screen.getByTestId("button-submit-bulk"));
    expect(await screen.findByText("Paid 2 workers")).toBeInTheDocument();
    expect(page.sent("POST", "/api/payroll/bulk-pay-workers")).toEqual([
      {
        clientRequestId,
        payments: [
          { employeeId: 4, amount: "55.25" },
          { employeeId: 5, amount: "80.50" },
        ],
        currency: "USD",
        paymentAccountType: "cash",
        paymentAccountId: "40",
        date: "2026-03-31",
        notes: "March",
      },
    ]);
    // The next run starts clean: nobody selected, amounts back to the salary.
    expect(screen.getByTestId("button-bulk-payment")).toBeDisabled();
    expect(screen.getByTestId("input-amount-4")).toHaveValue("60.00");
  });

  it("keeps the selection when the payment is refused", async () => {
    const page = await openWorkers({
      api: (api) => api.post("/api/payroll/bulk-pay-workers", respond(400, { message: "Not enough cash" })),
    });
    await page.user.click(screen.getByTestId("button-select-all-workers"));
    await pay(page);
    await page.user.click(screen.getByTestId("button-submit-bulk"));
    expect(await screen.findByText("Not enough cash")).toBeInTheDocument();
    await cancelAndDiscard(page, "button-cancel-bulk");
    expect(screen.getByTestId("button-bulk-payment")).toHaveTextContent("Pay Selected (3)");
    await page.user.click(screen.getByTestId("button-select-all-workers"));
    expect(screen.getByTestId("button-bulk-payment")).toBeDisabled();
  });

  it("asks for the account and date before posting", async () => {
    const page = await openWorkers();
    await page.user.click(screen.getByTestId("checkbox-worker-mobile-4"));
    fill("input-amount-mobile-4", "-5");
    expect(screen.getByTestId("input-amount-4")).toHaveValue("-5");
    await page.user.click(screen.getByTestId("button-bulk-payment"));
    await page.user.click(await screen.findByTestId("button-submit-bulk"));
    await waitFor(() => expect(screen.getByLabelText("Payment Date")).toHaveAttribute("aria-invalid", "true"));
    expect(page.writes()).toEqual([]);
  });

  it("pays a Kwacha salary natively at the approved rate, but a typed amount in dollars", async () => {
    const people = PEOPLE.map((person) =>
      person.id === 4 || person.id === 5 ? { ...person, monthlySalaryZmw: "1500.00" } : person
    );
    let rate: object = respond(404, { message: "none" });
    const page = await openWorkers({
      currency: { base: "USD", display: "ZMW", rate: 20, selected: "ZMW" },
      api: (api) => {
        api.get("/api/employees", people);
        api.get("/api/exchange-rates/latest", ({ query }) => (query.get("asOf") ? rate : { rate: 20 }));
      },
    });
    await page.user.click(within(row(4)).getByRole("checkbox"));
    await page.user.click(within(row(5)).getByRole("checkbox"));
    fill("input-amount-5", "10");
    await pay(page);
    expect(await screen.findByText(/An approved exchange rate is required/)).toBeInTheDocument();
    expect(screen.getByTestId("button-submit-bulk")).toBeDisabled();
    rate = { rate: "25" };
    fill("input-bulk-date", "2026-03-30");
    await waitFor(() => expect(screen.getByTestId("button-submit-bulk")).toBeEnabled());
    // 1,500 / 25 = 60 dollars, plus the 10 typed.
    expect(screen.getByTestId("dialog-bulk-payment")).toHaveTextContent("Total$ 70");
    await choose(page, "select-payroll-currency", "ZMW — Kwacha");
    expect(screen.getByTestId("dialog-bulk-payment")).toHaveTextContent(/1,?750/);
    await page.user.click(screen.getByTestId("button-submit-bulk"));
    await screen.findByText("Paid 2 workers");
    expect(page.sent("POST", "/api/payroll/bulk-pay-workers")[0]).toMatchObject({
      payments: [
        { employeeId: 4, useNativeSalary: true },
        { employeeId: 5, amount: "10" },
      ],
      currency: "ZMW",
      exchangeRate: "25",
    });
  });
});

describe("worker records", () => {
  it("creates a worker who starts today", async () => {
    const page = await openWorkers();
    await page.user.click(screen.getByTestId("button-create-worker"));
    fill("input-new-worker-firstname", "Nia");
    fill("input-new-worker-lastname", "Nyx");
    fill("input-new-worker-code", "NIA");
    fill("input-new-worker-salary", "70");
    fill("input-new-worker-department", "Yard");
    expect(screen.getByTestId("checkbox-new-worker-active")).toBeChecked();
    await page.user.click(screen.getByTestId("button-submit-new-worker"));
    expect(await screen.findByText("Worker created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/employees")).toEqual([
      {
        firstName: "Nia",
        lastName: "Nyx",
        code: "NIA",
        monthlySalary: "70",
        department: "Yard",
        active: true,
        companyId: 1,
        employeeType: "Worker",
        joinDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      },
    ]);
  });

  it("shows why a worker could not be created", async () => {
    const page = await openWorkers({
      api: (api) => api.post("/api/employees", respond(400, { message: "Employee code already exists" })),
    });
    await page.user.click(screen.getByTestId("button-create-worker"));
    await page.user.click(screen.getByTestId("button-submit-new-worker"));
    expect(await screen.findByText("Employee code already exists")).toBeInTheDocument();
  });

  it("saves an edit over the worker's saved values", async () => {
    let refuse = true;
    const page = await openWorkers({
      api: (api) => api.patch("/api/employees/4", () => (refuse ? respond(400, { message: "Not now" }) : { id: 4 })),
    });
    await menu(page, within(row(4)).getByTestId("button-actions-worker-4"), "button-edit-worker-4");
    await waitFor(() => expect(screen.getByTestId("input-edit-worker-firstname")).toHaveValue("Will"));
    fill("input-edit-worker-firstname", "William");
    fill("input-edit-worker-lastname", "Wayde");
    fill("input-edit-worker-code", "WI2");
    fill("input-edit-worker-salary", "65");
    fill("input-edit-worker-department", "Gate");
    await page.user.click(screen.getByTestId("checkbox-edit-worker-active"));
    await page.user.click(screen.getByTestId("button-submit-edit-worker"));
    expect(await screen.findByText("Not now")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-submit-edit-worker"));
    expect(await screen.findByText("Worker updated")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/employees/4")[1]).toEqual({
      firstName: "William",
      lastName: "Wayde",
      code: "WI2",
      monthlySalary: "65",
      salaryCurrency: "USD",
      department: "Gate",
      active: false,
    });
    expect(screen.queryByTestId("dialog-edit-worker")).toBeNull();
  });

  async function remove(page: RenderedPage) {
    await page.user.click(within(row(4)).getByTestId("button-delete-worker-4"));
    await answer(page, "Delete");
    await screen.findByText("Delete worker Will Wade?");
    await answer(page, /confirm/i);
  }

  it("deletes a worker, asking again when money is still owed", async () => {
    let owed = false;
    const page = await openWorkers({
      api: (api) =>
        api.delete("/api/employees/4", ({ query }) =>
          owed && !query.has("forceDelete")
            ? respond(409, { message: "Owed", employeeBalance: 12, ledgerBalance: 12, requiresConfirmation: true })
            : { message: "ok" }
        ),
    });
    await remove(page);
    expect(await screen.findByText("Worker deleted")).toBeInTheDocument();
    owed = true;
    await remove(page);
    expect(await screen.findByTestId("dialog-delete-worker-conflict")).toHaveTextContent("Ledger Balance: $ 12");
    await page.user.click(screen.getByTestId("button-confirm-force-delete-worker"));
    expect(await screen.findByText("Worker force-deleted")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", "/api/employees/4").map((call) => call.query.get("forceDelete"))).toEqual([
      null,
      null,
      "true",
    ]);
  });

  it("explains a refused delete", async () => {
    const page = await openWorkers({
      api: (api) => api.delete("/api/employees/4", respond(403, { message: "Only Admin users can delete employees" })),
    });
    await remove(page);
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
  });
});

describe("worker groups", () => {
  it("creates, fills, empties and deletes a group", async () => {
    const page = await openWorkers();
    await menu(page, "button-worker-groups", "button-create-worker-group");
    fill("input-worker-group-name", "  Night ");
    fill("input-worker-group-description", "Late shift");
    await page.user.click(screen.getByTestId("button-submit-worker-group"));
    expect(await screen.findByText("Group created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/worker-groups")).toEqual([{ name: "Night", description: "Late shift" }]);

    await menu(page, "button-worker-groups", "button-open-worker-group-8");
    expect(await screen.findByRole("checkbox", { name: "Will Wade" })).toBeChecked();
    await page.user.click(screen.getByRole("checkbox", { name: "Will Wade" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Zoe Zulu" }));
    await page.user.click(screen.getByTestId("button-close-group-members"));
    await choose(page, within(row(5)).getByTestId("select-move-group-5"), "Yard");
    await page.user.click(screen.getByTestId("button-delete-group-8"));
    await answer(page, "Delete");
    expect(await screen.findByText("Group deleted")).toBeInTheDocument();
    expect(page.writes().map((write) => `${write.method} ${write.path}`)).toEqual([
      "POST /api/worker-groups",
      "DELETE /api/worker-groups/8/members/4",
      "POST /api/worker-groups/8/members/5",
      "POST /api/worker-groups/8/members/5",
      "DELETE /api/worker-groups/8",
    ]);
  });

  it("reports every refusal", async () => {
    const refuse = (message: string) => respond(400, { message });
    const page = await openWorkers({
      api: (api) => {
        api.post("/api/worker-groups", refuse("Name in use"));
        api.post("/api/worker-groups/8/members/5", refuse("Cannot add"));
        api.delete("/api/worker-groups/8/members/4", refuse("Cannot remove"));
        api.delete("/api/worker-groups/8", refuse("Group is in use"));
      },
    });
    await menu(page, "button-worker-groups", "button-create-worker-group");
    fill("input-worker-group-name", "Yard");
    await page.user.click(screen.getByTestId("button-submit-worker-group"));
    expect(await screen.findByText("Name in use")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-worker-group"));
    await page.user.click(screen.getByTestId("button-manage-group-8"));
    await page.user.click(await screen.findByRole("checkbox", { name: "Will Wade" }));
    expect(await screen.findByText("Cannot remove")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Zoe Zulu" }));
    expect(await screen.findByText("Cannot add")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-close-group-members"));
    await page.user.click(screen.getByTestId("button-delete-group-8"));
    await answer(page, "Delete");
    expect(await screen.findByText("Group is in use")).toBeInTheDocument();
  });
});

describe("a worker's deduction", () => {
  it("goes through the ERP payroll route, which ERP-only users may use", async () => {
    let refuse = true;
    const page = await openWorkers({
      api: (api) =>
        api.post("/api/payroll/workers/4/deductions", () =>
          refuse ? respond(400, { message: "Too much" }) : { id: 1 }
        ),
    });
    await menu(page, within(row(4)).getByTestId("button-actions-worker-4"), "button-deduction-4");
    expect(await screen.findByTestId("button-submit-worker-deduction")).toBeDisabled();
    fill("input-worker-deduction-amount", "7.5");
    fill("input-worker-deduction-reason", "Uniform");
    fill("input-worker-deduction-date", "2026-03-10");
    await page.user.click(screen.getByTestId("button-submit-worker-deduction"));
    expect(await screen.findByText("Too much")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-submit-worker-deduction"));
    expect(await screen.findByText("Pending deduction saved.")).toBeInTheDocument();
    expect(page.writes()[1]).toEqual({
      method: "POST",
      path: "/api/payroll/workers/4/deductions",
      body: { amount: "7.5", reason: "Uniform", deductionDate: "2026-03-10" },
    });
    expect(screen.queryByTestId("dialog-worker-deduction")).toBeNull();
  });
});
