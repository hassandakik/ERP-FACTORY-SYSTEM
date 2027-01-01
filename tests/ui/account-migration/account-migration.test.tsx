/** Moving ledger accounts to another company: choosing, previewing, moving and moving back. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import AccountMigration from "@/pages/account-migration/AccountMigration";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/admin/account-migration";
const NORTH = { id: 13, name: "North", code: "N", companyType: "erp" };
const SOUTH = { id: 20, name: "South", code: "S", companyType: "properties" };
const PLANT = { id: 21, name: "Plant", code: "P", companyType: "factory" };
const account = (id: number, name: string, over: object = {}) => ({
  id,
  code: `A-${id}`,
  name,
  companyId: 13,
  openingBalance: "0.00",
  openingBalanceSide: "Dr",
  ...over,
});
const cash = account(501, "Cash");
const fuel = account(502, "Fuel", { openingBalance: "40.00", openingBalanceSide: "Cr" });
const item = (of: object, over: object = {}) => ({
  account: of,
  entryCount: 3,
  postedEntryCount: 3,
  closingBalance: 120,
  totalDebit: 200,
  totalCredit: 80,
  touchedVoucherCount: 0,
  exclusiveVoucherCount: 0,
  sharedVoucherCount: 0,
  codeConflict: null,
  ...over,
});
const preview = (accounts: object[], over: object = {}) => ({
  accounts,
  srcCompany: NORTH,
  destCompany: SOUTH,
  grandTotalEntries: 5,
  grandHistoryEntries: 6,
  grandClosing: -80.5,
  grandTotalDebit: 200,
  grandTotalCredit: 80,
  ...over,
});

function openPage(api: RenderPageOptions["api"] = () => undefined) {
  return renderPage(<AccountMigration />, {
    route: "/account-migration",
    role: "Developer",
    api: (fake) => {
      fake.get(`${ROOT}/companies`, [NORTH, SOUTH, PLANT]);
      fake.get(`${ROOT}/accounts/13`, [fuel, cash]);
      fake.get(`${ROOT}/pending`, []);
      api(fake);
    },
  });
}
type Page = ReturnType<typeof openPage>;

async function chooseCompany(page: Page, testId: string, name: RegExp) {
  await page.user.click(await screen.findByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name }));
}
async function chooseAccounts(page: Page, ...names: string[]) {
  await chooseCompany(page, "select-source-company", /North/);
  await page.user.click(await screen.findByTestId("select-accounts"));
  for (const name of names) await page.user.click(await screen.findByRole("option", { name }));
  await page.user.keyboard("{Escape}");
  await chooseCompany(page, "select-destination-company", /South/);
}
const previewButton = () => screen.getByRole("button", { name: "Preview migration" });

describe("moving accounts", () => {
  it("previews what would move and moves it after confirmation", async () => {
    const page = openPage((api) => {
      api.post(`${ROOT}/preview`, respond(404, { message: "Account 501 not found in source company" }));
      api.post(`${ROOT}/execute`, respond(409, { message: "Balance changed since the preview" }));
    });
    expect(previewButton()).toBeDisabled();
    await chooseAccounts(page, "Cash", "Fuel");
    await page.user.click(previewButton());
    expect(await screen.findByText("Account 501 not found in source company")).toBeInTheDocument();
    const cashItem = item(cash, {
      entryCount: 4,
      touchedVoucherCount: 3,
      exclusiveVoucherCount: 2,
      sharedVoucherCount: 1,
      codeConflict: { id: 9, name: "Till" },
    });
    page.api.post(
      `${ROOT}/preview`,
      preview([cashItem, item(fuel, { closingBalance: -200.5, touchedVoucherCount: 1, exclusiveVoucherCount: 1 })])
    );
    await page.user.click(previewButton());
    expect(await screen.findByText("$ 80.50 Cr")).toBeInTheDocument();
    expect(screen.getByText("6 historical entries in total")).toBeInTheDocument();
    const cashRow = screen.getByRole("button", { name: /^Cash/ });
    expect(cashRow).toHaveTextContent("Renamed");
    await page.user.click(cashRow);
    expect(screen.getByText("$ 120.00 Dr")).toBeInTheDocument();
    expect(screen.getByText(/^1 excluded\/non-posted/)).toBeInTheDocument();
    expect(screen.getByText(/^2 vouchers will move/)).toHaveTextContent("1 shared (stay in source)");
    expect(screen.getByText(/conflicts with existing account/)).toHaveTextContent(
      '"Till" — will be renamed to A-501-MIGRATED'
    );
    await page.user.click(cashRow);
    expect(screen.queryByText("$ 120.00 Dr")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /^Fuel/ }));
    expect(screen.getByText("40.00 Cr")).toBeInTheDocument();

    const confirm = async (name: string) => {
      await page.user.click(screen.getByRole("button", { name: "Execute migration" }));
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(dialog.getByText(/^This will move 2 accounts from North to South/)).toBeInTheDocument();
      await page.user.click(dialog.getByRole("button", { name }));
    };
    await confirm("Cancel");
    expect(page.api.callsTo("POST", `${ROOT}/execute`)).toEqual([]);
    await confirm("Confirm migration");
    expect(await screen.findByText("Balance changed since the preview")).toBeInTheDocument();
    page.api.post(`${ROOT}/execute`, { success: true, totalEntries: 7, accounts: [{}, {}] });
    await confirm("Confirm migration");
    expect(await screen.findByText("2 accounts moved with 7 entries.")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/execute`).at(-1)).toMatchObject({
      accountIds: [501, 502],
      srcCompanyId: 13,
      destCompanyId: 20,
    });
    // The page starts over, so the same accounts cannot be moved twice.
    expect(previewButton()).toBeDisabled();
    expect(screen.queryByText("Migration preview")).toBeNull();
  }, 15000);

  it("does not offer to confirm a preview of an earlier choice", async () => {
    let answer: (body: object) => void = () => undefined;
    const page = openPage((api) =>
      api.post(`${ROOT}/preview`, () => new Promise<object>((resolve) => (answer = resolve)))
    );
    await chooseAccounts(page, "Cash", "Fuel");
    await page.user.click(previewButton());
    await page.user.click(screen.getByRole("button", { name: "Remove Fuel" }));
    answer(preview([item(cash), item(fuel)]));
    await waitFor(() => expect(previewButton()).toBeEnabled());
    expect(screen.queryByText("Migration preview")).toBeNull();
    await page.user.click(previewButton());
    await waitFor(() => expect(page.api.callsTo("POST", `${ROOT}/preview`)).toHaveLength(2));
    answer(preview([item(cash)]));
    expect(await screen.findByText("Migration preview")).toBeInTheDocument();
  });

  it("hands over a freight balance against the previewed digest", async () => {
    const freightHandover = {
      digest: "abc",
      originalAccountId: 501,
      signedBalance: "-75.00",
      originalFreightTotal: "-300.00",
      tradeIds: [1, 2],
      historyEntryCount: 12,
      asOf: "2026-03-31",
    };
    const page = openPage((api) => {
      api.post(`${ROOT}/preview`, preview([item(cash)], { freightHandover }));
      api.post(`${ROOT}/execute`, {
        success: true,
        freightHandover: true,
        auditEventId: 88,
        tradeIds: [1, 2],
        totalEntries: 0,
        accounts: [{}],
      });
    });
    await chooseAccounts(page, "Cash", "Fuel");
    await page.user.click(screen.getByRole("checkbox", { name: /^Historical Properties freight handover/ }));
    // One creditor at a time.
    expect(previewButton()).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Remove Fuel" }));
    await page.user.click(previewButton());
    expect(await screen.findByText(/^Actual balance to transfer/)).toHaveTextContent("$ 75.00 Cr");
    expect(screen.getByText(/^2 linked POs/)).toHaveTextContent("$ 300.00 Cr");
    await page.user.click(screen.getByRole("button", { name: "Transfer verified freight balance" }));
    await page.user.click(await screen.findByRole("button", { name: "Confirm migration" }));
    expect(await screen.findByText(/^Freight account carried to Properties/)).toHaveTextContent(
      "Audit #88, 2 linked POs"
    );
    expect(page.sent("POST", `${ROOT}/preview`)[0]).toMatchObject({
      accountIds: [501],
      mode: "properties-freight-handover",
    });
    expect(page.sent("POST", `${ROOT}/execute`)[0]).toMatchObject({
      accountIds: [501],
      expectedFreightHandoverDigest: "abc",
    });
  });
});

describe("lists that do not load", () => {
  it("can be read again", async () => {
    const page = openPage((api) => {
      api.get(`${ROOT}/companies`, respond(403, {}));
      api.get(`${ROOT}/pending`, respond(403, {}));
      api.get(`${ROOT}/accounts/13`, respond(403, { message: "Accounts are locked" }));
    });
    expect(await screen.findByText("Companies could not be loaded.", undefined, { timeout: 8000 })).toBeInTheDocument();
    page.api.get(`${ROOT}/companies`, { companies: [NORTH, SOUTH] });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    await chooseCompany(page, "select-source-company", /North/);
    expect(await screen.findByText("Accounts are locked", undefined, { timeout: 8000 })).toBeInTheDocument();
    page.api.get(`${ROOT}/accounts/13`, { accounts: [cash] });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("select-accounts")).toBeInTheDocument();
    page.api.get(`${ROOT}/pending`, [
      {
        migrationId: "m",
        srcCompanyId: 98,
        destCompanyId: 99,
        movedVoucherIds: [],
        accountIds: [1],
        accounts: [{ accountId: 1, originalCode: "X-1", finalCode: "X-1" }],
      },
      { migrationId: "broken" },
    ]);
    await page.user.click(screen.getByRole("button", { name: "Retry loading migrations" }));
    expect(await screen.findByText(/Company 98/)).toHaveTextContent("Company 99");
    expect(screen.getAllByRole("button", { name: /^Move back to/ })).toHaveLength(1);
  }, 25000);
});

it("moves accounts back only after confirmation, and says when it was refused", async () => {
  const page = openPage((api) => {
    api.get(`${ROOT}/pending`, [
      {
        migrationId: "m-1",
        srcCompanyId: 13,
        destCompanyId: 20,
        accountIds: [501],
        movedVoucherIds: [900],
        accounts: [{ accountId: 501, originalCode: "CASH", finalCode: "CASH-M" }],
      },
    ]);
    api.post(`${ROOT}/undo`, respond(409, { message: "Vouchers were locked" }));
  });
  const ask = async (name: string) => {
    await page.user.click(await screen.findByRole("button", { name: "Move back to North" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Move accounts back?" }));
    expect(dialog.getByText(/^Return 1 account\(s\) to North/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name }));
  };
  await ask("Cancel");
  expect(page.writes()).toEqual([]);
  await ask("Confirm move back");
  // The reason is in the notice and in the confirmation, which stays open for another try.
  expect(await screen.findAllByText("Vouchers were locked")).not.toHaveLength(0);
  page.api.post(`${ROOT}/undo`, { success: true });
  await page.user.click(screen.getByRole("button", { name: "Confirm move back" }));
  expect(await screen.findByText("1 account returned to the original company.")).toBeInTheDocument();
  expect(page.sent("POST", `${ROOT}/undo`).at(-1)).toMatchObject({
    accounts: [{ accountId: 501, originalCode: "CASH" }],
    movedVoucherIds: [900],
    srcCompanyId: 13,
    destCompanyId: 20,
  });
});
