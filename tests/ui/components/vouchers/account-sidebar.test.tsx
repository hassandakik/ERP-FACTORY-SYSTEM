/** The account list beside a voucher: search, keyboard, projected balances and creating an expense account. */
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AccountSidebar, { type Account } from "@/components/AccountSidebar";
import { renderPage } from "../../pageHarness";

const ACCOUNTS: Account[] = [
  { id: 1, type: "bank", name: "City Bank", code: "B", balance: 1000 },
  { id: 2, type: "ledger", name: "Rent", code: "R", balance: 250 },
  { id: 3, type: "supplier", name: "Alpha", code: "A", balance: -40 },
  { id: 4, type: "ledger", name: "", code: "X" },
];
type SidebarProps = React.ComponentProps<typeof AccountSidebar>;

function Host(props: Partial<SidebarProps>) {
  const [search, setSearch] = useState("");
  const [highlighted, setHighlighted] = useState(-1);
  const filtered = ACCOUNTS.filter((account) => account.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <AccountSidebar
      accounts={ACCOUNTS}
      filteredAccounts={filtered}
      onSelectAccount={() => undefined}
      searchValue={search}
      onSearchChange={setSearch}
      selectedAccountId={2}
      selectedAccountType="ledger"
      highlightedIndex={highlighted}
      onHighlightedIndexChange={setHighlighted}
      {...props}
    />
  );
}
const search = () => screen.getByTestId("input-search-account");

describe("Voucher account list", () => {
  it.each([
    ["payment", "$ 850", "$ 400"],
    ["receipt", "$ 1,150", "$ 100"],
  ] as const)("shows what each balance becomes after the %s", async (mode, bank, rent) => {
    renderPage(
      <Host
        mode={mode}
        paymentAccountId={1}
        paymentAccountType="bank"
        voucherTotal={150}
        activeTargetLabel="Line 1"
        entries={[
          { accountType: "ledger", accountId: 2, accountName: "Rent", amount: "100" },
          { accountType: "ledger", accountId: 2, accountName: "Rent", amount: "50" },
        ]}
      />
    );
    expect(screen.getByTestId("text-active-target")).toHaveTextContent("Selecting for: Line 1");
    expect(screen.getByTestId("account-0")).toHaveTextContent(bank);
    expect(screen.getByTestId("account-1")).toHaveTextContent(rent);
    expect(within(screen.getByTestId("account-2")).getByText(/^\(\$ 40\)$/)).toBeInTheDocument();
    expect(screen.getByTestId("account-3")).toHaveTextContent("Unnamed account");
    expect(screen.getByText("In this voucher")).toBeInTheDocument();
    expect(screen.getByText("All accounts")).toBeInTheDocument();
  });

  it("moves with the arrow keys and takes the highlighted account, or the first match", async () => {
    const onSelectAccount = vi.fn();
    const page = renderPage(<Host onSelectAccount={onSelectAccount} />);
    await page.user.type(search(), "{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    expect(onSelectAccount).toHaveBeenLastCalledWith(ACCOUNTS[1]);
    await page.user.type(search(), "alp{Enter}");
    expect(screen.getByTestId("text-account-count")).toHaveTextContent("Showing 1 of 4");
    expect(onSelectAccount).toHaveBeenLastCalledWith(ACCOUNTS[2]);
    await page.user.click(screen.getByTestId("account-0"));
    expect(onSelectAccount).toHaveBeenCalledTimes(3);
    await page.user.type(search(), "zz{ArrowDown}{Enter}");
    expect(screen.getByText("No accounts found")).toBeInTheDocument();
    expect(onSelectAccount).toHaveBeenCalledTimes(3);
  });

  it("creates a missing expense account in a factory company, by Enter or by the button", async () => {
    const fuel: Account = { id: 9, type: "ledger", name: "Fuel", code: "F" };
    const onAutoCreateAccount = vi.fn(async (name: string) => (name === "Fuel" ? fuel : null));
    const onSelectAccount = vi.fn();
    const onCreateAccount = vi.fn();
    const page = renderPage(<Host isFactoryCompany {...{ onAutoCreateAccount, onSelectAccount, onCreateAccount }} />);
    await page.user.type(search(), "Fuel{Enter}");
    await waitFor(() => expect(onSelectAccount).toHaveBeenCalledExactlyOnceWith(fuel));
    await page.user.type(search(), " oil");
    await page.user.click(screen.getByRole("button", { name: 'Create "Fuel oil"' }));
    await waitFor(() => expect(onAutoCreateAccount).toHaveBeenLastCalledWith("Fuel oil"));
    expect(onSelectAccount).toHaveBeenCalledOnce();
    await page.user.click(screen.getByTestId("button-create-new-account"));
    expect(onCreateAccount).toHaveBeenCalledOnce();
  });
});
