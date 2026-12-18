/** Mount the Vouchers page on its Journal or Credit Note tab and drive a journal line by line. */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import Vouchers from "@/pages/Vouchers";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const CASH = { id: 11, name: "Cash in Hand", code: "1000", accountType: "Cash" };
export const RENT = { id: 12, name: "Rent Expense", code: "6100", accountType: "Expense" };
export const SALES = { id: 13, name: "Sales Revenue", code: "4000", accountType: "Income" };
export const BANK = { id: 21, bankName: "City Bank", accountNumber: "0042", currency: "USD" };

/** The tab and voucher id come from the address bar, as the app reads window.location. */
export function openVouchers(tab: string, options: RenderPageOptions & { edit?: number } = {}): RenderedPage {
  const { edit, ...rest } = options;
  const route = `/vouchers?tab=${tab}${edit ? `&edit=${edit}` : ""}`;
  window.history.replaceState(null, "", route);
  return renderPage(<Vouchers />, {
    route,
    ...rest,
    api: (api) => {
      api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [] });
      api.get("/api/ledger-accounts", [CASH, RENT, SALES]);
      api.get("/api/bank-accounts", [BANK]);
      rest.api?.(api);
    },
  });
}

/** Choose an account for a journal line through its search box and the account list. */
export async function pickAccount(page: RenderedPage, line: number, name: string): Promise<void> {
  const input = await screen.findByTestId(`input-journal-account-${line}`);
  await page.user.click(input);
  await page.user.type(input, name.split(" ")[0]);
  // The desktop account panel lists the matches; pick from it.
  const panel = (await screen.findByRole("heading", { name: "Search Accounts" })).closest(
    "[class*='voucher-journal-account-panel']"
  ) as HTMLElement;
  const option = await within(panel).findByRole("button", { name: new RegExp(`^${name}`) });
  await page.user.click(option);
  await waitFor(() => expect(input).toHaveValue(name));
}

export async function setType(page: RenderedPage, line: number, type: "DR" | "CR"): Promise<void> {
  await page.user.click(screen.getByTestId(`input-journal-type-${line}`));
  await page.user.click(await screen.findByRole("option", { name: type }));
}

export async function setAmount(page: RenderedPage, line: number, amount: string): Promise<void> {
  const input = screen.getByRole("textbox", { name: `Amount, line ${line + 1}` });
  await page.user.clear(input);
  await page.user.type(input, amount);
}

/** "Total Debit" / "Total Credit" read from their summary tiles. */
export function total(label: "Total Debit" | "Total Credit"): string {
  return (
    defined(
      within(defined(screen.getByText(label).parentElement, "getByText(label).parentElement"))
        .getAllByText(/./)
        .at(-1),
      "...entElement!).getAllByText(/./).at(-1)"
    ).textContent ?? ""
  );
}
