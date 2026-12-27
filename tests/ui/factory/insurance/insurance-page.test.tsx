/** The insurance tab: members, extra charges, monthly entries, workbook import and the member statement. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryInsurance from "@/pages/factory/payroll-hub/FactoryInsurance";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";

const MEMBERS = "/api/insurance/members";
const CHARGES = "/api/insurance/extra-charges";
const PREVIEW = "/api/insurance/import/preview";
const APPLY = "/api/insurance/import/apply";
const CLEAR = "/api/insurance/admin/clear-all";
const member = (id: number, name: string, extra: object = {}) => ({
  id,
  companyId: 1,
  name,
  nationality: "Congolese",
  positionWorking: "Operator",
  insuranceNumber: `INS-${id}`,
  startDate: "2025-01-01",
  amount: "20",
  dob: null,
  notes: null,
  active: true,
  ledgerAccountId: 5,
  createdAt: "2025-01-01",
  ...extra,
});
const ROWS = [member(1, "Amina"), member(2, "Bako", { active: false, nationality: null, amount: "9.5" })];
const ACCOUNTS = [
  { id: 30, name: "Insurance Expense" },
  { id: 31, name: "Main Cash" },
];
const open = (options: RenderPageOptions = {}) =>
  renderPage(<FactoryInsurance />, {
    appMode: "factory",
    company: { companyType: "factory", role: "Admin" },
    ...options,
    api: (api) => {
      api
        .get(MEMBERS, ROWS)
        .get("/api/ledger-accounts", ACCOUNTS)
        .get("/api/accounts/ledger/30/balance", { balance: 120.5 });
      options.api?.(api);
    },
  });
type Page = ReturnType<typeof open>;
const dialog = async () => within(await screen.findByRole("dialog"));
async function pickAccount(page: Page, label: string, name: string) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name }));
}

describe("Insurance members", () => {
  it("counts members, opens the expense account and finds people by name or position", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = open();
    expect(await screen.findByTestId("row-member-1")).toHaveTextContent("Amina");
    expect(screen.getByTestId("stat-total")).toHaveTextContent("2");
    expect(screen.getByTestId("stat-active")).toHaveTextContent("1");
    await waitFor(() => expect(screen.getByTestId("stat-expense-balance")).toHaveTextContent("120.50"));
    screen.getByRole("button", { name: /Insurance Expense/ }).focus();
    await page.user.keyboard("{Enter}");
    expect(opened).toHaveBeenCalledWith("/factory/accounts?accountId=30&accountType=ledger", "_blank");
    await page.user.type(screen.getByRole("searchbox"), "bako");
    await waitFor(() => expect(screen.queryByTestId("row-member-1")).toBeNull());
    await page.user.type(screen.getByRole("searchbox"), "zz");
    expect(await screen.findByText("No members match your search.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("switch-show-inactive"));
    await waitFor(() => expect(page.api.callsTo("GET", MEMBERS).at(-1)?.query.get("includeInactive")).toBe("true"));
  });

  it("adds, edits, deactivates and deletes a member", async () => {
    let answer: object = respond(400, { message: "Refused" });
    const page = open({
      api: (api) =>
        api
          .post(MEMBERS, () => answer)
          .patch(`${MEMBERS}/1`, () => answer)
          .patch(`${MEMBERS}/1/toggle`, () => answer)
          .delete(`${MEMBERS}/1`, () => answer),
    });
    await screen.findByTestId("row-member-1");
    await page.user.click(screen.getByTestId("button-add-member"));
    await page.user.type(await screen.findByTestId("input-member-name"), "Chloe");
    fireEvent.change(screen.getByTestId("input-member-startdate"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByTestId("input-member-amount"), { target: { value: "15" } });
    await waitFor(() => expect(screen.getByTestId("button-save-member")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-member"));
    expect(await screen.findByText("Refused")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-save-member"));
    expect(await screen.findByText("Member added")).toBeInTheDocument();
    expect(page.sent("POST", MEMBERS).at(-1)).toMatchObject({ name: "Chloe", amount: "15", dob: null });

    await page.user.click(screen.getByTestId("button-edit-1"));
    expect(await screen.findByTestId("input-member-name")).toHaveValue("Amina");
    await page.user.type(screen.getByTestId("input-member-notes"), "Night shift");
    await page.user.click(screen.getByTestId("button-save-member"));
    expect(await screen.findByText("Member updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${MEMBERS}/1`).at(-1)).toMatchObject({ notes: "Night shift", nationality: "Congolese" });

    answer = respond(500, { message: "Toggle failed" });
    await page.user.click(screen.getByTestId("button-toggle-1"));
    expect(await screen.findByText("Toggle failed")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-toggle-1"));
    expect(await screen.findByText("Status updated")).toBeInTheDocument();

    answer = respond(409, { message: "Has vouchers" });
    await page.user.click(screen.getByTestId("button-delete-1"));
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    expect(await screen.findByText("Has vouchers")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Member deleted")).toBeInTheDocument();
  }, 30_000);

  it("offers a retry when members cannot be loaded, and no changes to a viewer", async () => {
    let answer: object = respond(500, { message: "Members offline" });
    const page = open({
      role: "View Only",
      company: { companyType: "factory", role: "View Only" },
      api: (api) => api.get(MEMBERS, () => answer),
    });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    expect(screen.getByText("Members offline")).toBeInTheDocument();
    answer = [];
    await page.user.click(retry);
    expect(await screen.findByText(/No insurance members yet/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-extra-charges")).toBeNull();
  });
});

describe("Extra insurance charges", () => {
  it("posts between two accounts, repeating a failed request under the same id", async () => {
    let answer: object = respond(503, { message: "Connection lost" });
    const page = open({ api: (api) => api.post(CHARGES, () => answer) });
    await screen.findByTestId("row-member-1");
    await page.user.click(screen.getByTestId("button-extra-charges"));
    const post = await screen.findByTestId("button-extra-charges-submit");
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-05-02" } });
    await page.user.type(screen.getByLabelText("Notes"), "July");
    await pickAccount(page, "Debit Account (Dr)", "Insurance Expense");
    await pickAccount(page, "Credit Account (Cr)", "Insurance Expense");
    expect(post).toBeDisabled();
    await pickAccount(page, "Credit Account (Cr)", "Main Cash");
    await page.user.click(post);
    expect(await screen.findByText("Connection lost")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "0" } });
    await page.user.click(post);
    expect(await screen.findByText("Fill in all fields with a valid amount.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "12.5" } });
    answer = {};
    await page.user.click(post);
    expect(await screen.findByText("Extra charge posted")).toBeInTheDocument();
    const [first, second] = page.sent("POST", CHARGES);
    expect(first).toEqual({
      voucherDate: "2026-05-02",
      amount: "12.50",
      debitAccountId: 30,
      creditAccountId: 31,
      notes: "July",
      clientRequestId: expect.any(String),
    });
    expect(second).toEqual(first);
    await page.user.click(screen.getByTestId("button-extra-charges"));
    expect(await screen.findByLabelText("Amount")).toHaveValue("");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }, 30_000);
});

describe("Monthly insurance entries", () => {
  it("posts the chosen month and links to the Daybook", async () => {
    let answer: object = respond(409, { message: "Already posted" });
    const page = open({ api: (api) => api.post("/api/insurance/generate", () => answer) });
    await screen.findByTestId("row-member-1");
    await page.user.click(screen.getByTestId("button-generate-entries"));
    await page.user.click(await screen.findByTestId("select-gen-month"));
    await page.user.click(await screen.findByRole("option", { name: "March" }));
    await page.user.click(screen.getByTestId("select-gen-year"));
    await page.user.click((await screen.findAllByRole("option"))[1]);
    await page.user.click(screen.getByTestId("button-confirm-gen"));
    expect(await screen.findByText("Already posted")).toBeInTheDocument();
    answer = { period: "March", membersCount: 1, totalAmount: "20" };
    await page.user.click(screen.getByTestId("button-confirm-gen"));
    expect(await screen.findByText(/entries posted — March/)).toBeInTheDocument();
    expect(page.sent("POST", "/api/insurance/generate")[0]).toMatchObject({ month: 3 });
    await page.user.click(screen.getByRole("button", { name: "View in Daybook" }));
    expect(page.path()).toBe("/factory/daybook");
  });
});

describe("Insurance workbook", () => {
  const preview = (extra: object = {}) => ({
    rows: [{ sheetName: "January", monthStart: "2026-01-01", name: "Amina", amount: "20", startDate: "2025-01-01" }],
    errors: [],
    warnings: [{ sheetName: "Notes", message: "Sheet skipped" }],
    recognizedSheets: [{ sheetName: "January", monthStart: "2026-01-01", rowCount: 1 }],
    ignoredSheets: [],
    ...extra,
  });

  it("previews before importing, and does not import a workbook with errors", async () => {
    let shown: object = respond(400, { message: "Not a workbook" });
    let applied: object = respond(500, { message: "Import refused" });
    const page = open({ api: (api) => api.post(PREVIEW, () => shown).post(APPLY, () => applied) });
    await screen.findByTestId("row-member-1");
    await page.user.click(screen.getByTestId("button-import-insurance"));
    const box = await dialog();
    const check = box.getByTestId("button-preview-insurance-import");
    const apply = box.getByTestId("button-apply-insurance-import");
    expect(check).toBeDisabled();
    await page.user.upload(box.getByLabelText("Workbook"), new File(["x"], "insurance.xlsx"));
    await page.user.click(check);
    expect(await screen.findByText("Not a workbook")).toBeInTheDocument();
    shown = preview({
      errors: [
        { sheetName: "", message: "No name" },
        { sheetName: "January", row: 4, message: "Bad" },
      ],
    });
    await page.user.click(check);
    expect(await box.findByText("Workbook errors")).toBeInTheDocument();
    expect(box.getByText("January row 4: Bad")).toBeInTheDocument();
    expect(apply).toBeDisabled();
    fireEvent.change(box.getByLabelText("Workbook year"), { target: { value: "2025" } });
    expect(box.queryByText("Workbook errors")).toBeNull();
    shown = preview();
    await page.user.click(check);
    expect(await box.findByText("Ready to import")).toBeInTheDocument();
    expect(box.getByText("Notes: Sheet skipped")).toBeInTheDocument();
    await page.user.click(apply);
    expect(await screen.findByText("Import refused")).toBeInTheDocument();
    applied = { createdMembers: 0, updatedMembers: 1, monthlyAmountsUpserted: 1 };
    await page.user.click(apply);
    expect(await screen.findByText("Insurance workbook imported")).toBeInTheDocument();
    expect(page.sent("POST", APPLY).at(-1)).toMatchObject({ rows: [{ name: "Amina" }] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-import-insurance"));
    await page.user.click((await dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }, 30_000);

  it("clears everything only after the phrase is typed", async () => {
    let answer: object = respond(500, { message: "Still in use" });
    const page = open({ api: (api) => api.post(CLEAR, () => answer) });
    await screen.findByTestId("row-member-1");
    await page.user.click(screen.getByTestId("button-clear-all-insurance"));
    const confirm = await screen.findByTestId("button-confirm-clear-insurance");
    expect(confirm).toBeDisabled();
    await page.user.type(screen.getByTestId("input-clear-insurance-confirmation"), "CLEAR ALL INSURANCE");
    await page.user.click(confirm);
    expect(await screen.findByText("Still in use")).toBeInTheDocument();
    answer = { membersDeleted: 2, vouchersDeleted: 3, ledgerAccountsArchived: 1 };
    await page.user.click(confirm);
    expect(await screen.findByText("Insurance records cleared")).toBeInTheDocument();
    expect(page.sent("POST", CLEAR).at(-1)).toEqual({ confirmation: "CLEAR ALL INSURANCE" });
  });
});

describe("Insurance statement", () => {
  const entry = (id: number, extra: object) => ({
    id,
    voucherId: id,
    voucherNumber: `V-${id}`,
    voucherDate: "2026-01-31",
    description: "Monthly",
    debitAmount: null,
    creditAmount: null,
    narration: null,
    ...extra,
  });

  it("lists credits and debits with their balance, or says why there are none", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(`${MEMBERS}/1/entries`, () => answer) });
    await page.user.click(await screen.findByTestId("row-member-1"));
    const drawer = await dialog();
    expect(drawer.getByText(/Amina — Insurance Statement/)).toBeInTheDocument();
    const retry = await drawer.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = [entry(1, { creditAmount: "20" }), entry(2, { debitAmount: "5", narration: "Paid", description: null })];
    await page.user.click(retry);
    expect(await drawer.findByTestId("row-entry-2")).toHaveTextContent("Paid");
    expect(drawer.getByText("Net Balance").nextSibling).toHaveTextContent("15");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("saves the member list and a statement to Excel", async () => {
    const saved = captureDownloads();
    const page = open({
      api: (api) =>
        api
          .get(`${MEMBERS}/1/entries`, [entry(1, { creditAmount: "20" }), entry(2, { debitAmount: "5" })])
          .get("/api/excel-export/appearance", {
            appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
            companyName: "Factory",
          }),
    });
    await screen.findByTestId("row-member-1");
    await page.user.click(screen.getByTestId("button-export-insurance-members"));
    await page.user.click((await screen.findAllByRole("menuitem", { name: /Excel/ }))[0]);
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    const members = (await workbookRows(saved[0])).map((cells) => cells.join("|"));
    expect(members.find((line) => line.includes("Bako"))).toContain("9.5|Inactive");
    await page.user.click(screen.getByTestId("row-member-1"));
    await screen.findByTestId("row-entry-1");
    await page.user.click(screen.getByTestId("button-export-insurance-statement"));
    await page.user.click((await screen.findAllByRole("menuitem", { name: /Excel/ }))[0]);
    await waitFor(() => expect(saved).toHaveLength(2), { timeout: 15_000 });
    const entries = (await workbookRows(saved[1])).map((cells) => cells.join("|"));
    expect(entries.find((line) => line.includes("V-1"))).toContain("Monthly|20|");
    expect(entries.find((line) => line.includes("V-2"))).toContain("Monthly||5");
  }, 60_000);
});
