/** Factory advances tab: worker deductions, repayments and which tabs a user has. */
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { assertRecordChange } from "@/pages/factory/factoryadvancestab/utils";
import { respond } from "../../pageHarness";
import type { FakeRequest } from "../../fakeApi";
import { completeReadAnswer } from "../../completeReadStubs";
import { captureDownloads, workbookRows } from "../downloads";
import { pickOption, rowCells } from "../pickers";
import { dialogClosed, openAdvances } from "./advancesWorld";

const DEDUCTIONS = "/api/factory/worker-deductions";
const REPAYMENTS = "/api/factory/advance-repayments";
const deduction = (id: number, changes = {}) => ({
  id,
  companyId: 1,
  workerId: 1,
  workerName: "Alice Uwase",
  amount: "10.00",
  reason: "Uniform",
  deductionDate: "2026-06-02",
  applied: false,
  payrollId: null,
  createdAt: "2026-06-02T08:00:00.000Z",
  ...changes,
});
type Deduction = ReturnType<typeof deduction>;
const historyOf =
  (rows: Deduction[]) =>
  ({ query }: FakeRequest) =>
    completeReadAnswer(`${DEDUCTIONS}?${query}`, rows);
const three = [
  deduction(1),
  deduction(2, { workerId: 2, workerName: "Bruno Mugisha", reason: null }),
  deduction(3, { applied: true, payrollId: 5, workerName: null }),
];

async function openDeductions(rows: Deduction[], options: Parameters<typeof openAdvances>[0] = {}) {
  const page = openAdvances({
    ...options,
    api: (api) => {
      api.get(DEDUCTIONS, historyOf(rows));
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("subtab-deductions"));
  return page;
}

describe("deductions", () => {
  it("shows what is still to deduct, by worker and status, and exports it", async () => {
    const files = captureDownloads();
    const page = await openDeductions(three);
    expect(await screen.findByText(/2 item\(s\)/)).toBeVisible();
    expect(rowCells("row-deduction-2").slice(0, 5)).toEqual(["Bruno Mugisha", "02/06/2026", "—", "$10.00", "Pending"]);
    expect(screen.queryByTestId("row-deduction-3")).not.toBeInTheDocument();
    await pickOption(page, "select-filter-deduction-status", "Applied");
    expect(rowCells("row-deduction-3")).toContain("Applied");
    expect(screen.queryByTestId("button-delete-deduction-3")).not.toBeInTheDocument();
    await pickOption(page, "select-filter-deduction-status", "All");
    await pickOption(page, "select-filter-deduction-worker", "Bruno Mugisha");
    expect(screen.queryByTestId("row-deduction-1")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-export-deductions"));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    expect((await workbookRows(files[0])).flat()).toEqual(expect.arrayContaining(["Bruno Mugisha", 10, "Pending"]));
    await pickOption(page, "select-filter-deduction-worker", "Chantal Ineza");
    expect(screen.getByText("No deductions found")).toBeVisible();
  });

  it("pages through more than a hundred, starting over when the filter changes", async () => {
    const page = await openDeductions(Array.from({ length: 101 }, (_, index) => deduction(index + 1)));
    expect(await screen.findByText(/101 matching deductions · Page 1 \/ 2/)).toBeVisible();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByTestId("row-deduction-101")).toBeVisible();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.queryByTestId("row-deduction-101")).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    await pickOption(page, "select-filter-deduction-worker", "Alice Uwase");
    expect(await screen.findByText(/Page 1 \/ 2/)).toBeVisible();
  });

  it("records a deduction for an active worker", async () => {
    const path = "/api/factory/workers/1/deductions";
    const page = await openDeductions([], {
      api: (api) => api.post(path, respond(400, { message: "Amount is too high" })),
    });
    await page.user.click(await screen.findByTestId("button-add-deduction"));
    const submit = await screen.findByTestId("button-submit-deduction");
    expect(submit).toBeDisabled();
    await page.user.click(screen.getByTestId("select-deduction-worker"));
    expect(await screen.findByRole("option", { name: "Bruno Mugisha" })).toBeVisible();
    expect(screen.queryByRole("option", { name: "Chantal Ineza" })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("option", { name: "Alice Uwase" }));
    fireEvent.change(screen.getByTestId("input-deduction-amount"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByTestId("input-deduction-date"), { target: { value: "2026-06-03" } });
    await page.user.type(screen.getByTestId("input-deduction-reason"), "Gloves");
    await page.user.click(submit);
    expect(await screen.findByText("Amount is too high")).toBeInTheDocument();
    page.api.post(path, { id: 7 });
    await page.user.click(submit);
    expect(await screen.findByText("Deduction recorded")).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({ amount: "12.5", reason: "Gloves", deductionDate: "2026-06-03" });
    await dialogClosed();
  });

  it("deletes a deduction only when confirmed", async () => {
    const path = "/api/factory/workers/1/deductions/1";
    const page = await openDeductions(three, {
      api: (api) => api.delete(path, respond(409, { message: "Already applied" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-deduction-1"));
    const dialog = await screen.findByTestId("dialog-confirm-delete-deduction");
    expect(dialog).toHaveTextContent("Delete the $10.00 deduction for Alice Uwase?");
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await dialogClosed();
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-deduction-1"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-deduction"));
    expect(await screen.findByText("Already applied")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Close dialog" }));
    await dialogClosed();
    await page.user.click(screen.getByTestId("button-delete-deduction-1"));
    page.api.delete(path, { success: true });
    await page.user.click(await screen.findByTestId("button-confirm-delete-deduction"));
    expect(await screen.findByText("Deduction deleted")).toBeInTheDocument();
    await dialogClosed();
  });

  it("offers another try when the deductions cannot be read", async () => {
    const page = await openDeductions([], {
      api: (api) => api.get(DEDUCTIONS, respond(500, { message: "Database is busy" })),
    });
    expect(await screen.findByText("Database is busy")).toBeVisible();
    page.api.get(DEDUCTIONS, historyOf(three));
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-deduction-1")).toBeVisible();
  });
});

describe("repayments", () => {
  it("reads the repayments of one worker and exports them", async () => {
    const files = captureDownloads();
    const repayment = {
      id: 5,
      advanceId: 1,
      workerId: 1,
      repaymentDate: "2026-06-10",
      amount: "40.00",
      cashAccountId: null,
      notes: null,
      createdAt: "2026-06-10T08:00:00.000Z",
      advanceDate: null,
      advanceAmount: "100.00",
      advanceRemainingBalance: "60.00",
      workerName: "Alice Uwase",
      cashAccountName: null,
    };
    const page = openAdvances({
      api: (api) =>
        api.get(REPAYMENTS, ({ query }) => {
          const items = query.get("workerId") === "2" ? [] : [repayment];
          return { items, page: 1, limit: 250, total: items.length, hasMore: false };
        }),
    });
    await page.user.click(await screen.findByTestId("subtab-repayments"));
    await screen.findByTestId("row-repayment-5");
    expect(rowCells("row-repayment-5")).toEqual(["Alice Uwase", "—", "10/06/2026", "$40.00", "—", "—"]);
    await page.user.click(screen.getByTestId("button-export-repayments"));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    expect((await workbookRows(files[0])).flat()).toEqual(expect.arrayContaining(["Alice Uwase", "10/06/2026", 40]));
    await pickOption(page, "select-repayments-filter-worker", "Bruno Mugisha");
    expect(await screen.findByText("No repayments found")).toBeVisible();
  });

  it("offers another try when they cannot be read", async () => {
    const page = openAdvances({ api: (api) => api.get(REPAYMENTS, respond(500, { message: "Down" })) });
    await page.user.click(await screen.findByTestId("subtab-repayments"));
    page.api.get(REPAYMENTS, { items: [], page: 1, limit: 250, total: 0, hasMore: false });
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No repayments found")).toBeVisible();
  });
});

describe("a user who may not change records", () => {
  it("is stopped with the reason", () => {
    expect(() => assertRecordChange({ allowed: false, reason: "Read only" })).toThrow("Read only");
    expect(() => assertRecordChange({ allowed: false })).toThrow("");
    expect(() => assertRecordChange({ allowed: true })).not.toThrow();
    expect([formatUsdOrZero("12.5"), formatUsdOrZero(null), formatUsdOrZero("abc")]).toEqual([
      "$12.50",
      "$0.00",
      "$0.00",
    ]);
  });

  it("sees the deductions without a way to change them", async () => {
    await openDeductions(three, { role: "View Only" });
    await screen.findByTestId("row-deduction-1");
    expect(screen.queryByTestId("button-add-deduction")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-deduction-1")).not.toBeInTheDocument();
  });
});

describe("the tabs a user has", () => {
  it("opens the first one that is not hidden, or says there is none", async () => {
    const hidden = (...hiddenCostFields: string[]) => ({ companyId: 1, hasFactoryAccess: true, hiddenCostFields });
    const page = openAdvances({
      api: (api) => {
        api.get("/api/factory/settings", { advancesTabRepaymentsEnabled: false });
        api.get("/api/factory/my-access", hidden("hide_tab_advances_advances"));
        api.get(DEDUCTIONS, historyOf(three));
      },
    });
    await waitFor(() => expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Deductions"]));
    expect(await screen.findByTestId("row-deduction-1")).toBeVisible();
    page.unmount();
    openAdvances({
      api: (api) =>
        api.get(
          "/api/factory/my-access",
          hidden("hide_tab_advances_advances", "hide_tab_advances_repayments", "hide_tab_advances_deductions")
        ),
    });
    expect(await screen.findByText("No Advances tabs are available for this user.")).toBeVisible();
  });
});
