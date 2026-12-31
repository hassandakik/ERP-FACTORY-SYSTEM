import { screen, waitFor, within, fireEvent } from "@testing-library/react";
import { openVouchers, chooseSourceAccount, fillEntry, CASH, RENT } from "./voucherPaymentPage";
import {
  openVouchers as openJournal,
  pickAccount,
  setType,
  setAmount,
  CASH as JOURNAL_CASH,
  RENT as JOURNAL_RENT,
} from "./voucherJournalPage";

const PATH = "/api/split-voucher-plans";
const ASSET = { id: 77, name: "Prepaid Expenses", accountType: "Asset", code: "PREPAID_EXPENSES" };
function workspace(ledgers: { id: number; name: string; code: string; accountType: string }[]) {
  return { plans: [], ledgers: [...ledgers, ASSET], banks: [], today: "2099-12-31", defaultPrepaidAccountId: ASSET.id };
}
async function enableSplit(page: ReturnType<typeof openVouchers>) {
  await page.user.click(await screen.findByTestId("split-monthly-toggle"));
  await screen.findByTestId("split-monthly-mode");
  fireEvent.change(screen.getByTestId("split-start-date"), { target: { value: "2099-01-01" } });
  await waitFor(() => expect(screen.getByTestId("split-end-date")).toHaveValue("2100-01-01"));
}

describe("integrated monthly split voucher", () => {
  it("uses the normal payment accounts and amount, previews and creates only the split schedule", async () => {
    const page = openVouchers({
      api: (api) => {
        api.get(PATH, workspace([CASH, RENT]));
        api.post(PATH, { id: 1 });
      },
    });
    await chooseSourceAccount(page, CASH.name);
    await fillEntry(page, 0, RENT.name, "12000");
    await enableSplit(page);
    const section = within(screen.getByTestId("split-voucher-inline"));
    expect(section.getAllByRole("row")).toHaveLength(14);
    expect(section.getByText("Upfront payment")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("split-prepaid-account"));
    expect(await screen.findByText("Automatic — Prepaid Expenses")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    const button = screen.getByTestId("button-save-voucher");
    await waitFor(() => expect(button).toBeEnabled());
    await page.user.click(button);
    await waitFor(() => expect(page.sent("POST", PATH)).toHaveLength(1));
    expect(page.sent("POST", PATH)[0]).toMatchObject({
      mode: "prepaid",
      voucherType: "Payment",
      total: "12000",
      cashAccountId: CASH.id,
      expenseAccountId: RENT.id,
      prepaidAccountId: ASSET.id,
      startDate: "2099-01-01",
      endDate: "2100-01-01",
    });
    expect(page.sent("POST", "/api/vouchers/payment-receipt")).toHaveLength(0);
    await waitFor(() => expect(screen.getByTestId("split-monthly-toggle")).not.toBeChecked());
  });
  it("uses the selected start day each month and saves future monthly payments without an upfront voucher", async () => {
    const page = openVouchers({
      api: (api) => {
        api.get(PATH, workspace([CASH, RENT]));
        api.post(PATH, { id: 3 });
      },
    });
    await chooseSourceAccount(page, CASH.name);
    await fillEntry(page, 0, RENT.name, "100");
    await enableSplit(page);
    await page.user.click(screen.getByTestId("split-monthly-mode"));
    await page.user.click(await screen.findByRole("option", { name: "Scheduled payments" }));
    await page.user.click(screen.getByTestId("split-monthly-duration"));
    await page.user.click(await screen.findByRole("option", { name: "3 months" }));
    expect(screen.getByTestId("split-end-date")).toHaveValue("2099-04-01");
    const section = within(screen.getByTestId("split-voucher-inline"));
    expect(section.getAllByRole("row")).toHaveLength(4);
    expect(section.queryByText("Upfront payment")).not.toBeInTheDocument();
    expect(section.getByText(/33\.34/)).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("split-end-date"), { target: { value: "2099-02-15" } });
    expect(screen.getByTestId("split-monthly-duration")).toHaveTextContent("Custom dates");
    expect(section.getAllByRole("row")).toHaveLength(3);
    fireEvent.change(screen.getByTestId("split-end-date"), { target: { value: "2099-03-31" } });
    await page.user.click(screen.getByTestId("checkbox-optional"));
    expect(screen.getByTestId("button-save-voucher")).toBeDisabled();
    await page.user.click(screen.getByTestId("checkbox-optional"));
    await page.user.click(screen.getByTestId("button-save-voucher"));
    await waitFor(() => expect(page.sent("POST", PATH)).toHaveLength(1));
    expect(page.sent("POST", PATH)[0]).toMatchObject({
      mode: "scheduled",
      voucherType: "Payment",
      scheduledPaymentVoucher: true,
      paymentDate: null,
      prepaidAccountId: null,
      endDate: "2099-03-31",
    });
    expect(page.sent("POST", "/api/vouchers/payment-receipt")).toHaveLength(0);
  });
  it("preserves the existing role restriction", async () => {
    openVouchers({ role: "Manager" });
    await screen.findByTestId("button-save-voucher");
    expect(screen.queryByTestId("split-monthly-toggle")).not.toBeInTheDocument();
  });
  it("can schedule the existing balanced journal without an upfront payment", async () => {
    const page = openJournal("journal", {
      api: (api) => {
        api.get(PATH, workspace([JOURNAL_CASH, JOURNAL_RENT]));
        api.post(PATH, { id: 2 });
      },
    });
    await pickAccount(page, 0, JOURNAL_RENT.name);
    await setAmount(page, 0, "100");
    await page.user.click(screen.getByTestId("button-journal-add-row"));
    await setType(page, 1, "CR");
    await pickAccount(page, 1, JOURNAL_CASH.name);
    await setAmount(page, 1, "100");
    await enableSplit(page);
    await page.user.click(screen.getByTestId("split-monthly-mode"));
    await page.user.click(await screen.findByRole("option", { name: "Monthly journals" }));
    const section = within(screen.getByTestId("split-voucher-inline"));
    expect(section.queryByText("Upfront payment")).not.toBeInTheDocument();
    expect(section.getAllByRole("row")).toHaveLength(13);
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    await waitFor(() => expect(page.sent("POST", PATH)).toHaveLength(1));
    expect(page.sent("POST", PATH)[0]).toMatchObject({
      mode: "scheduled",
      voucherType: "Journal",
      paymentDate: null,
      prepaidAccountId: null,
      total: "100",
      cashAccountId: JOURNAL_CASH.id,
      expenseAccountId: JOURNAL_RENT.id,
    });
    expect(page.sent("POST", "/api/vouchers/journal")).toHaveLength(0);
  });
});
