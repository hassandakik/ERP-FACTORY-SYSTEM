/** Payroll hub, insurance: members, monthly entries, extra charges, statement, import and clearing. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryInsurance from "@/pages/factory/payroll-hub/FactoryInsurance";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { fileInput, pickOption, rowCells } from "../pickers";
import { click, fill, openTab } from "./employeeWorld";

const MEMBERS = "/api/insurance/members";
const member = (id: number, name: string, changes = {}) => ({
  id,
  companyId: 1,
  name,
  nationality: "Lebanese",
  positionWorking: "Driver",
  insuranceNumber: `N-${id}`,
  startDate: "2026-01-10",
  amount: "25.00",
  dob: "1990-02-03",
  notes: null,
  active: true,
  ledgerAccountId: 70,
  createdAt: "2026-01-10T08:00:00.000Z",
  ...changes,
});
const bare = { nationality: null, positionWorking: null, insuranceNumber: null, dob: null, amount: "30.00" };
const open = (options: RenderPageOptions = {}) =>
  openTab(<FactoryInsurance />, {
    ...options,
    api: (api) => {
      api.get(MEMBERS, ({ query }) => [
        member(1, "Samir"),
        member(2, "Rita", bare),
        ...(query.get("includeInactive") === "true" ? [member(3, "Omar", { active: false })] : []),
      ]);
      api.get("/api/ledger-accounts", [
        { id: 60, name: "Insurance Expense", code: "6010" },
        { id: 4, name: "Main cash", code: "1001" },
      ]);
      api.get("/api/accounts/ledger/60/balance", { balance: 480 });
      options.api?.(api);
    },
  });

describe("members", () => {
  it("lists active members with their totals, and the inactive ones on request", async () => {
    const page = open();
    await screen.findByTestId("row-member-1");
    expect(rowCells("row-member-1").slice(0, 7)).toEqual([
      "Samir",
      "N-1",
      "Lebanese",
      "Driver",
      "10/01/2026",
      "03/02/1990",
      "$25.00",
    ]);
    expect(screen.getByTestId("badge-status-1")).toHaveTextContent("Active");
    expect(rowCells("row-member-2").slice(1, 6)).toEqual(["—", "—", "—", "10/01/2026", "—"]);
    expect(screen.getByTestId("stat-amount")).toHaveTextContent("$55");
    await waitFor(() => expect(screen.getByTestId("stat-expense-balance")).toHaveTextContent("480"));
    await click(page, "switch-show-inactive");
    expect(await screen.findByTestId("badge-status-3")).toHaveTextContent("Inactive");
    await page.user.type(screen.getByTestId("input-search"), "driver");
    await waitFor(() => expect(screen.queryByTestId("row-member-2")).not.toBeInTheDocument());
    await page.user.type(screen.getByTestId("input-search"), "x");
    expect(await screen.findByText("No members match your search.")).toBeVisible();
  });

  it("adds a member and edits one", async () => {
    const page = open({ api: (api) => api.post(MEMBERS, respond(400, { message: "Name is taken" })) });
    await click(page, "button-add-member");
    fill("input-member-name", "Nour");
    fill("input-member-startdate", "2026-06-01");
    fill("input-member-amount", "20");
    await click(page, "button-save-member");
    expect(await screen.findByText("Name is taken")).toBeInTheDocument();
    page.api.post(MEMBERS, respond(201, member(4, "Nour")));
    await click(page, "button-save-member");
    expect(await screen.findByText("Member added")).toBeInTheDocument();
    const empty = { nationality: null, positionWorking: null, insuranceNumber: null, dob: null, notes: null };
    expect(page.sent("POST", MEMBERS).at(-1)).toEqual({
      ...empty,
      name: "Nour",
      startDate: "2026-06-01",
      amount: "20",
    });
    page.api.patch(`${MEMBERS}/2`, member(2, "Rita"));
    await click(page, "button-edit-2");
    expect(await screen.findByTestId("input-member-name")).toHaveValue("Rita");
    fill("input-member-notes", "Part time");
    await click(page, "button-save-member");
    expect(await screen.findByText("Member updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${MEMBERS}/2`)[0]).toMatchObject({ name: "Rita", notes: "Part time" });
  });

  it("switches a member off and deletes one, showing refusals", async () => {
    const page = open({
      api: (api) =>
        api
          .patch(`${MEMBERS}/1/toggle`, respond(500, { message: "Busy" }))
          .delete(`${MEMBERS}/1`, respond(409, { message: "Samir has posted entries" })),
    });
    await click(page, "button-toggle-1");
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    page.api.patch(`${MEMBERS}/1/toggle`, member(1, "Samir", { active: false }));
    await click(page, "button-toggle-1");
    expect(await screen.findByText("Status updated")).toBeInTheDocument();
    await click(page, "button-delete-1");
    await click(page, "button-confirm-delete");
    expect(await screen.findByText("Samir has posted entries")).toBeInTheDocument();
    page.api.delete(`${MEMBERS}/1`, { success: true });
    await click(page, "button-confirm-delete");
    expect(await screen.findByText("Member deleted")).toBeInTheDocument();
  });

  it("offers to try again when the members cannot be read", async () => {
    let up = false;
    const page = open({
      role: "View Only",
      api: (api) => api.get(MEMBERS, () => (up ? [] : respond(500, { message: "Busy" }))),
    });
    const retry = await screen.findByRole("button", { name: "Retry" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText("No insurance members yet. Add one to get started.")).toBeVisible();
    expect(screen.queryByTestId("button-generate-entries")).not.toBeInTheDocument();
  });

  it("opens the statement of a member from the row", async () => {
    const entry = (id: number, debitAmount: string, creditAmount: string, narration: string | null) => ({
      id,
      voucherId: id,
      voucherNumber: `JV-${id}`,
      voucherDate: "2026-05-31",
      description: null,
      debitAmount,
      creditAmount,
      narration,
    });
    let up = false;
    const page = open({
      api: (api) =>
        api.get(`${MEMBERS}/1/entries`, () =>
          up ? [entry(1, "0", "25.00", "May"), entry(2, "10.00", "0", null)] : respond(500, { message: "Busy" })
        ),
    });
    await click(page, "row-member-1");
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    await screen.findByTestId("row-entry-1");
    expect(rowCells("row-entry-1")).toEqual(["31/05/2026", "JV-1", "May", "$25.00", "—"]);
    expect(rowCells("row-entry-2")).toEqual(["31/05/2026", "JV-2", "—", "—", "$10.00"]);
    expect(screen.getByText("Net Balance").parentElement).toHaveTextContent("$15.00");
  });
});

describe("posting", () => {
  it("generates the entries of a month and links to the daybook", async () => {
    const GENERATE = "/api/insurance/generate";
    const page = open({ api: (api) => api.post(GENERATE, respond(409, { message: "May was already posted" })) });
    await click(page, "button-generate-entries");
    await pickOption(page, "select-gen-month", "May");
    await pickOption(page, "select-gen-year", "2025");
    await click(page, "button-confirm-gen");
    expect(await screen.findByText("May was already posted")).toBeInTheDocument();
    page.api.post(GENERATE, { period: "May 2025", membersCount: 2, totalAmount: "55.00" });
    await click(page, "button-confirm-gen");
    expect(await screen.findByText("Insurance entries posted — May 2025")).toBeInTheDocument();
    expect(page.sent("POST", GENERATE).at(-1)).toEqual({ month: 5, year: 2025 });
    await page.user.click(screen.getByRole("button", { name: "View in Daybook" }));
    expect(page.path()).toBe("/factory/daybook");
  });

  it("posts an extra charge between two accounts, found by name", async () => {
    const CHARGES = "/api/insurance/extra-charges";
    const page = open({ api: (api) => api.post(CHARGES, respond(500, { message: "Busy" })) });
    await click(page, "button-extra-charges");
    const dialog = within(await screen.findByRole("dialog", { name: "Add Extra Charges" }));
    const search = () => screen.findByLabelText("Search accounts...");
    await page.user.click(dialog.getByLabelText("Debit Account (Dr)"));
    await page.user.type(await search(), "insur");
    await page.user.click(await screen.findByRole("option", { name: "Insurance Expense" }));
    expect(dialog.getByLabelText("Debit Account (Dr)")).toHaveTextContent("Insurance Expense");
    await page.user.click(dialog.getByLabelText("Credit Account (Cr)"));
    await page.user.type(await search(), "zzz");
    expect(await screen.findByText("No matching accounts.")).toBeVisible();
    await page.user.clear(await search());
    await page.user.type(await search(), "main");
    await page.user.click(await screen.findByRole("option", { name: "Main cash" }));
    expect(screen.getByTestId("button-extra-charges-submit")).toBeDisabled();
    await page.user.type(dialog.getByLabelText("Amount"), "12.5");
    await page.user.type(dialog.getByLabelText(/^Notes/), "Card fee");
    await click(page, "button-extra-charges-submit");
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    page.api.post(CHARGES, { success: true });
    await click(page, "button-extra-charges-submit");
    expect(await screen.findByText("Extra charge posted")).toBeInTheDocument();
    const [first, second] = page.sent("POST", CHARGES);
    expect(second).toEqual(first);
    expect(second).toMatchObject({
      voucherDate: "2026-06-15",
      amount: "12.50",
      debitAccountId: 60,
      creditAccountId: 4,
      notes: "Card fee",
    });
  });
});

describe("workbook and clearing", () => {
  const PREVIEW = "/api/insurance/import/preview";
  const row = { sheetName: "May", monthStart: "2026-05-01", name: "Samir", amount: "25", startDate: "2026-05-01" };
  const sheet = { sheetName: "May", monthStart: "2026-05-01", rowCount: 1 };
  const preview = (changes = {}) => ({
    rows: [row],
    errors: [],
    warnings: [],
    recognizedSheets: [sheet],
    ignoredSheets: [],
    ...changes,
  });

  it("previews a workbook, stops on its errors, then imports it", async () => {
    const APPLY = "/api/insurance/import/apply";
    const page = open({
      api: (api) =>
        api
          .post(PREVIEW, respond(400, { message: "Not a workbook" }))
          .post(APPLY, respond(500, { message: "Import stopped" })),
    });
    await click(page, "button-import-insurance");
    const file = new File(["x"], "insurance.xlsx");
    await screen.findByTestId("input-insurance-import-file");
    await page.user.upload(fileInput("input-insurance-import-file"), file);
    await click(page, "button-preview-insurance-import");
    expect(await screen.findByText("Not a workbook")).toBeInTheDocument();
    page.api.post(
      PREVIEW,
      preview({
        rows: [],
        errors: [
          { sheetName: "May", row: 3, message: "Amount is missing" },
          { sheetName: "", message: "No month" },
        ],
        warnings: [{ sheetName: "Totals", message: "Sheet ignored" }],
      })
    );
    await click(page, "button-preview-insurance-import");
    expect(await screen.findByText("May row 3: Amount is missing")).toBeVisible();
    expect(screen.getByText("Workbook: No month")).toBeVisible();
    expect(screen.getByText("Totals: Sheet ignored")).toBeVisible();
    expect(screen.getByTestId("button-apply-insurance-import")).toBeDisabled();
    page.api.post(PREVIEW, preview());
    await click(page, "button-preview-insurance-import");
    expect(await screen.findByText("Ready to import")).toBeVisible();
    await click(page, "button-apply-insurance-import");
    expect(await screen.findByText("Import stopped")).toBeInTheDocument();
    page.api.post(APPLY, { createdMembers: 1, updatedMembers: 0, monthlyAmountsUpserted: 1 });
    await click(page, "button-apply-insurance-import");
    expect(await screen.findByText("Insurance workbook imported")).toBeInTheDocument();
    expect(page.sent("POST", APPLY).at(-1)).toEqual({ rows: [row] });
  });

  it("clears everything only after the phrase is typed, and only for an administrator", async () => {
    const CLEAR = "/api/insurance/admin/clear-all";
    const page = open({ api: (api) => api.post(CLEAR, respond(500, { message: "Busy" })) });
    await click(page, "button-clear-all-insurance");
    await page.user.type(await screen.findByTestId("input-clear-insurance-confirmation"), "CLEAR ALL");
    expect(screen.getByTestId("button-confirm-clear-insurance")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-clear-insurance-confirmation"), " INSURANCE");
    await click(page, "button-confirm-clear-insurance");
    expect(await screen.findByText("Clear failed")).toBeInTheDocument();
    page.api.post(CLEAR, { membersDeleted: 2, vouchersDeleted: 3, ledgerAccountsArchived: 1 });
    await click(page, "button-confirm-clear-insurance");
    expect(await screen.findByText("Insurance records cleared")).toBeInTheDocument();
    expect(page.sent("POST", CLEAR).at(-1)).toEqual({ confirmation: "CLEAR ALL INSURANCE" });
  });

  it("does not offer clearing to a manager", async () => {
    open({ role: "Manager" });
    await screen.findByTestId("row-member-1");
    expect(screen.queryByTestId("button-clear-all-insurance")).not.toBeInTheDocument();
  });
});
