/** Mount the Vouchers page (payment / receipt tabs) with one company's accounts. */
import React from "react";
import { screen } from "@testing-library/react";
import Vouchers from "@/pages/Vouchers";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const CASH = { id: 31, code: "1000", name: "Main Cash", accountType: "Cash" };
export const RENT = { id: 51, code: "6100", name: "Office Rent", accountType: "Expense" };
export const SALES = { id: 52, code: "4000", name: "Sales Income", accountType: "Income" };
export const BANK = {
  id: 41,
  accountNumber: "001-22",
  bankName: "City Bank",
  accountName: "Operating",
  balance: "5000",
};

export const SIDEBAR = [
  { id: RENT.id, type: "ledger", name: RENT.name, code: RENT.code, balance: 0 },
  { id: SALES.id, type: "ledger", name: SALES.name, code: SALES.code, balance: 0 },
  { id: 7, type: "supplier", name: "Atlas Traders", code: "S-7", balance: -250 },
];

export function openVouchers(options: RenderPageOptions & { search?: string } = {}): RenderedPage {
  const { search, ...rest } = options;
  // The page reads ?edit= from the browser address, not the router.
  window.history.replaceState(null, "", "/vouchers" + (search ?? ""));
  return renderPage(<Vouchers />, {
    route: "/vouchers" + (search ?? ""),
    ...rest,
    api: (api) => {
      api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [] });
      api.get("/api/bank-accounts", [BANK]);
      api.get("/api/ledger-accounts", [CASH, RENT, SALES]);
      api.get("/api/accounts/voucher-sidebar", SIDEBAR);
      api.get("/api/employees", []);
      api.get("/api/fixed-assets", []);
      rest.api?.(api);
    },
  });
}

/** Choose the Pay from / Receive into account by typing its name. */
export async function chooseSourceAccount(
  page: RenderedPage,
  name: string,
  testId: "input-pay-from" | "input-receive-in" = "input-pay-from"
): Promise<void> {
  const field = await screen.findByTestId(testId);
  await page.user.click(field);
  await page.user.type(field, name);
  await page.user.keyboard("{Enter}");
}

/** Fill one entry row: account picked from the sidebar search, then the amount. */
export async function fillEntry(page: RenderedPage, row: number, account: string, amount: string): Promise<void> {
  const input = screen.getByTestId(`input-account-${row}`);
  await page.user.click(input);
  await page.user.type(input, account);
  await page.user.keyboard("{Enter}");
  await page.user.type(screen.getByTestId(`input-amount-${row}`), amount);
}

export async function saveVoucher(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByTestId("button-save-voucher"));
}
