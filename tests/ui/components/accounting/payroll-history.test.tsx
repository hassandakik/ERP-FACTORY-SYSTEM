/** Saved payroll runs: paying a draft in USD or kwacha, deleting a draft and undoing a paid run. */
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ERPRunPayroll from "@/components/ERPRunPayroll";
import type { PayrollRun, PayrollRunItem } from "@/components/erprunpayroll/types";
import { clearAllToasts } from "@/hooks/use-toast";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const RUNS = "/api/payroll/runs";
const item = (over: Partial<PayrollRunItem> = {}): PayrollRunItem => ({
  id: 1,
  runId: 5,
  employeeId: 1,
  employeeName: "Ada Mensah",
  groupName: null,
  baseSalary: "300.00",
  deduction: "20.00",
  payrollDeduction: "10.00",
  netPay: "270.00",
  ...over,
});
const run = (id: number, status: string, over: Partial<PayrollRun> = {}): PayrollRun => ({
  id,
  status,
  date: "2026-05-31",
  notes: null,
  paymentAccountId: null,
  paidAt: null,
  createdAt: "2026-05-31T00:00:00.000Z",
  itemCount: 1,
  totalNet: "270.00",
  totalBase: "300.00",
  items: [item()],
  ...over,
});

async function openHistory(runs: PayrollRun[], options: RenderPageOptions = {}) {
  const page = renderPage(<ERPRunPayroll />, {
    ...options,
    api: (api) => {
      api.get(RUNS, runs);
      api.get("/api/ledger-accounts", [{ id: 70, name: "Petty Cash", code: "PC", accountType: "Cash" }]);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("tab-payroll-history"));
  await screen.findByTestId(`row-run-${runs[0].id}`);
  return page;
}
async function openPay(page: ReturnType<typeof renderPage>, id = 5) {
  await page.user.click(screen.getByTestId(`button-pay-run-${id}`));
  return within(await screen.findByRole("dialog", { name: "Pay Payroll Draft" }));
}
async function pickCash(page: ReturnType<typeof renderPage>) {
  await page.user.click(screen.getByTestId("select-pay-account"));
  await page.user.click(await screen.findByRole("option", { name: /Petty Cash/ }));
}
/** Paying prints the run a moment later. Wait for it, so its message does not replace one of the next test. */
const printed = () => screen.findByText("Pop-up blocked");
afterEach(() => act(clearAllToasts));
const zmw = (rate: string | null): RenderPageOptions => ({
  currency: { base: "USD", display: "ZMW", rate: 20 },
  api: (api) => {
    api.get("/api/exchange-rates/latest", rate === null ? respond(404, { message: "none" }) : { rate });
    api.patch(`${RUNS}/5`, { ok: true });
  },
});

describe("Paying a payroll draft", () => {
  it("refreshes advances separately and pays only the reviewed preview", async () => {
    const draft = run(5, "DRAFT");
    const advanceReview = "a".repeat(64);
    const page = await openHistory([draft], {
      api: (api) =>
        api.patch(`${RUNS}/5`, {
          ...draft,
          advanceReview,
          totalNet: "290.00",
          items: [item({ deduction: "0.00", netPay: "290.00" })],
        }),
    });
    const dialog = await openPay(page);
    await pickCash(page);
    await page.user.click(dialog.getByTestId("button-refresh-advances"));
    expect(await dialog.findByText(/Review the updated/)).toBeInTheDocument();
    expect(dialog.getByText("Ada Mensah").closest("tr")).toHaveTextContent("290");
    expect(page.sent("PATCH", `${RUNS}/5`)).toEqual([{ action: "preview-advances" }]);
    await page.user.click(dialog.getByTestId("button-confirm-pay"));
    await screen.findByText("Payroll paid");
    expect(page.sent("PATCH", `${RUNS}/5`)[1]).toMatchObject({ action: "pay", advanceReview, paymentAccountId: 70 });
    await printed();
  });
  it("shows the breakdown, needs a cash account and posts the payment once", async () => {
    const page = await openHistory([run(5, "DRAFT", { notes: "May wages" })], {
      api: (api) => api.patch(`${RUNS}/5`, { ok: true }),
    });
    const dialog = await openPay(page);
    expect(dialog.getByText("May wages")).toBeInTheDocument();
    const row = dialog.getByText("Ada Mensah").closest("tr");
    expect(row).toHaveTextContent(/300.*-.*20.*-.*10.*270/);
    expect(dialog.getByTestId("button-confirm-pay")).toBeDisabled();
    await pickCash(page);
    await page.user.click(dialog.getByTestId("button-confirm-pay"));
    expect(await screen.findByText("Payroll paid")).toBeInTheDocument();
    expect(page.sent("PATCH", `${RUNS}/5`)).toEqual([{ action: "pay", currency: "USD", paymentAccountId: 70 }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await printed();
  });

  it("sends nothing when cancelled and keeps the draft when the server refuses", async () => {
    const page = await openHistory([run(5, "DRAFT")], {
      api: (api) => api.patch(`${RUNS}/5`, respond(409, { message: "Not enough cash" })),
    });
    let dialog = await openPay(page);
    await page.user.click(dialog.getByTestId("button-cancel-pay"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
    dialog = await openPay(page);
    await pickCash(page);
    await page.user.click(dialog.getByTestId("button-confirm-pay"));
    expect(await screen.findByText(/Not enough cash/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("pays kwacha salaries at the approved rate for the payroll date", async () => {
    const native = item({ nativeSalaryZmw: "6000.00", nativeNetPayZmw: "5400.00", salaryExchangeRate: "20" });
    const usdOnly = item({ id: 2, employeeName: "Kofi Boateng", deduction: "0", payrollDeduction: "" });
    const page = await openHistory([run(5, "DRAFT", { items: [native, usdOnly] })], zmw("20"));
    const dialog = await openPay(page);
    await waitFor(() => expect(dialog.queryByText(/Regenerate this draft/)).not.toBeInTheDocument());
    await page.user.click(dialog.getByTestId("select-payroll-currency"));
    await page.user.click(await screen.findByRole("option", { name: /ZMW/ }));
    expect(dialog.getByText("Ada Mensah").closest("tr")).toHaveTextContent(/6,000.*5,400/);
    expect(dialog.getByText("Kofi Boateng").closest("tr")).toHaveTextContent(/6,000.*——.*5,400/);
    expect(dialog.getByText(/mark the payroll as paid/)).toHaveTextContent("10,800");
    expect(dialog.getByText(/USD equivalent: .*540/)).toBeInTheDocument();
    await pickCash(page);
    await page.user.click(dialog.getByTestId("button-confirm-pay"));
    await waitFor(() =>
      expect(page.sent("PATCH", `${RUNS}/5`)).toEqual([
        { action: "pay", currency: "ZMW", exchangeRate: "20", paymentAccountId: 70 },
      ])
    );
    await printed();
  });

  it.each([
    ["changed", "21"],
    ["is missing", null],
  ])("refuses to pay when the approved rate %s", async (_, rate) => {
    const native = item({ nativeSalaryZmw: "6000.00", salaryExchangeRate: "20" });
    const page = await openHistory([run(5, "DRAFT", { items: [native] })], zmw(rate));
    const dialog = await openPay(page);
    expect(await dialog.findByText(/Regenerate this draft before paying/)).toBeInTheDocument();
    await pickCash(page);
    expect(dialog.getByTestId("button-confirm-pay")).toBeDisabled();
  });
});

describe("Removing payroll runs", () => {
  it.each([
    ["Draft deleted", { ok: true }],
    [/Run is locked/, respond(409, { message: "Run is locked" })],
  ])("deletes a draft only after confirming: %s", async (shown, answer) => {
    const page = await openHistory([run(5, "DRAFT")], { api: (api) => api.delete(`${RUNS}/5`, answer) });
    await page.user.click(screen.getByTestId("button-delete-run-5"));
    expect(page.writes()).toEqual([]);
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(page.sent("DELETE", `${RUNS}/5`)).toHaveLength(1);
  });

  it.each([
    ["Payroll undone", { ok: true }],
    [/Month is closed/, respond(409, { message: "Month is closed" })],
  ])("undoes a paid run only after confirming: %s", async (shown, answer) => {
    const page = await openHistory([run(6, "PAID", { paidAt: "2026-06-01" })], {
      api: (api) => api.post(`${RUNS}/6/undo`, answer),
    });
    await page.user.click(screen.getByTestId("button-undo-run-6"));
    await page.user.click(await screen.findByTestId("button-confirm-undo"));
    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(page.sent("POST", `${RUNS}/6/undo`)).toEqual([{}]);
  });

  it("offers no changes to a view-only user", async () => {
    await openHistory([run(5, "DRAFT"), run(6, "PAID")], { role: "View Only" });
    for (const id of ["button-pay-run-5", "button-delete-run-5", "button-undo-run-6"]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  });
});
