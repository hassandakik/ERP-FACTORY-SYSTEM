/** The payment and receipt lines grid: typing accounts, keyboard movement, currency entry and the phone sheet. */
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Account } from "@/components/AccountSidebar";
import { VoucherEntriesTable } from "@/components/vouchers/VoucherEntriesTable";
import { Form } from "@/components/ui/form";
import { voucherMoney, walletMoney } from "@/pages/vouchers/voucherMoney";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { renderPage, type RenderPageOptions } from "../../pageHarness";

const ACCOUNTS: Account[] = [
  { id: 11, type: "ledger", name: "Rent", code: "RNT", balance: 250 },
  { id: 12, type: "supplier", name: "Alpha Traders", code: "ALP", balance: 90 },
  { id: 13, type: "bank", name: "City Bank", code: "BNK" },
];
type Line = VoucherFormData["entries"][number];
const blank: Line = { accountType: "ledger", accountId: 0, accountName: "", amount: "", narration: "" };
const rent: Line = { accountType: "ledger", accountId: 11, accountName: "Rent", amount: "40.00", narration: "" };

interface HostProps {
  lines?: Line[];
  factory?: boolean;
  currency?: "EUR" | "CFA";
  onCreate?: (name: string) => Promise<Account | null>;
  onCommit?: (index: number) => void;
  onLines: (lines: Line[]) => void;
}

/** What the voucher form gives the grid: the form, the active row and the account list filtered by the search. */
function VoucherHost({ lines = [blank], factory, currency, onCreate, onCommit, onLines }: HostProps) {
  const form = useForm<VoucherFormData>({ defaultValues: { entries: lines } });
  const fieldArray = useFieldArray({ control: form.control, name: "entries" });
  const [active, setActive] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [highlighted, setHighlighted] = useState(-1);
  const entries = form.watch("entries");
  onLines(entries);
  const matches = ACCOUNTS.filter((account) => account.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <Form {...form}>
      <VoucherEntriesTable
        form={form}
        fieldArray={fieldArray}
        entries={entries}
        total={entries.reduce((sum, line) => sum + (Number(line.amount) || 0), 0)}
        money={currency === "EUR" ? walletMoney("EUR") : voucherMoney(currency ?? "USD", null)}
        mode="payment"
        onAmountCommit={onCommit}
        activeRow={active}
        filteredSidebarAccounts={matches}
        sidebarAccounts={ACCOUNTS}
        sidebarHighlightedIndex={highlighted}
        setSidebarHighlightedIndex={setHighlighted}
        setSidebarSearchValue={setSearch}
        handleSidebarAccountSelect={(account) => {
          if (active === null) return;
          form.setValue(`entries.${active}.accountId`, account.id);
          form.setValue(`entries.${active}.accountType`, account.type);
          form.setValue(`entries.${active}.accountName`, account.name);
        }}
        onRowFocus={setActive}
        onRowBlur={() => undefined}
        isFactoryCompany={factory}
        onAutoCreateAccount={onCreate}
      />
    </Form>
  );
}

function renderLines(props: Omit<HostProps, "onLines"> = {}, options: RenderPageOptions = {}) {
  let current: Line[] = [];
  const page = renderPage(<VoucherHost {...props} onLines={(lines) => (current = lines)} />, options);
  return { page, lines: () => current };
}
const account = (line: number) => screen.getByLabelText(`Account, line ${line}`);
const amount = (line: number) => screen.getByLabelText(`Amount, line ${line}`);

describe("Entering lines from the keyboard", () => {
  it("picks the highlighted account, moves to the amount and opens the next line", async () => {
    const onCommit = vi.fn();
    const { page, lines } = renderLines({ onCommit });
    await page.user.click(account(1));
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}{Enter}");
    expect(account(1)).toHaveValue("Alpha Traders");
    expect(screen.getByTestId("mobile-entry-card-0")).toHaveTextContent("Supplier");

    await page.user.keyboard("{Tab}");
    await waitFor(() => expect(amount(1)).toHaveFocus());
    await page.user.keyboard("125.5{Enter}");
    await waitFor(() => expect(account(2)).toHaveFocus());
    expect(onCommit).toHaveBeenCalledWith(0);
    expect(lines()).toEqual([
      expect.objectContaining({
        accountType: "supplier",
        accountId: 12,
        accountName: "Alpha Traders",
        amount: "125.5",
      }),
      expect.objectContaining({ accountId: 0, amount: "" }),
    ]);
    expect(screen.getByTestId("text-running-0")).toHaveTextContent("125.50");
    expect(screen.getByTestId("text-running-1")).toHaveTextContent("125.50");
  });

  it("does not open another line while the last one is empty", async () => {
    const { page, lines } = renderLines();
    await page.user.click(amount(1));
    await page.user.keyboard("{Tab}{Enter}");
    expect(lines()).toHaveLength(1);
    await page.user.type(amount(1), "10");
    await page.user.keyboard("{Tab}");
    await waitFor(() => expect(lines()).toHaveLength(2));
  });

  it("moves between lines with the arrow keys and stops at the ends", async () => {
    const { page } = renderLines({ lines: [rent, { ...rent, amount: "5.00" }] });
    await page.user.click(amount(1));
    await page.user.keyboard("{ArrowUp}");
    expect(amount(1)).toHaveFocus();
    await page.user.keyboard("{ArrowDown}");
    await waitFor(() => expect(amount(2)).toHaveFocus());
    await page.user.keyboard("{ArrowDown}{ArrowRight}");
    expect(amount(2)).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    await waitFor(() => expect(amount(1)).toHaveFocus());
    await page.user.keyboard("{ArrowRight}");
    await waitFor(() => expect(account(2)).toHaveFocus());
    await page.user.click(amount(2));
    await page.user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(account(2)).toHaveFocus());
  });

  it("leaves the line alone when nothing matches what was typed", async () => {
    const { page, lines } = renderLines();
    await page.user.type(account(1), "zzz");
    await page.user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
    expect(lines()[0]).toMatchObject({ accountId: 0, accountName: "zzz" });
  });

  it("adds and removes lines and shows each account's balance and the subtotal", async () => {
    const { page, lines } = renderLines({ lines: [rent] });
    expect(screen.getByText(/^bal/)).toHaveTextContent("250");
    expect(screen.queryByRole("button", { name: "Remove line 1" })).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-row"));
    expect(screen.getByText("2 entries")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Narration, line 2"), "June");
    expect(lines()[1].narration).toBe("June");
    await page.user.click(screen.getByTestId("button-remove-1"));
    expect(screen.getByText("1 entry")).toBeInTheDocument();
    expect(lines()).toHaveLength(1);
  });
});

describe("Factory companies", () => {
  const created: Account = { id: 77, type: "ledger", name: "Diesel", code: "DSL" };

  it("creates an account that does not exist yet and reuses one that does", async () => {
    const onCreate = vi.fn(async () => created);
    const { page, lines } = renderLines({ factory: true, onCreate, lines: [blank, blank] });
    await page.user.type(account(1), "Diesel{Enter}");
    await waitFor(() => expect(lines()[0].accountId).toBe(77));
    expect(onCreate).toHaveBeenCalledExactlyOnceWith("Diesel");
    await page.user.type(account(2), "rent{Enter}");
    await waitFor(() => expect(lines()[1]).toMatchObject({ accountId: 11, accountName: "Rent" }));
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it("keeps the typed name when the account could not be created", async () => {
    const { page, lines } = renderLines({ factory: true, onCreate: async () => null });
    await page.user.type(account(1), "Diesel{Enter}");
    expect(lines()[0]).toMatchObject({ accountId: 0, accountName: "Diesel" });
  });
});

describe("Currency", () => {
  const shown = { currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" } } as const;

  it("keeps an amount as typed in the voucher's currency, and shows it so", async () => {
    const onCommit = vi.fn();
    const { page, lines } = renderLines({ lines: [{ ...rent, amount: "" }], onCommit, currency: "CFA" }, shown);
    expect(screen.getByRole("columnheader", { name: "Amount (CFA)" })).toBeInTheDocument();
    await page.user.type(amount(1), "1200");
    fireEvent.blur(amount(1));
    expect(lines()[0].amount).toBe("1200");
    expect(screen.getByTestId("text-running-0")).toHaveTextContent("CFA 1,200");
    expect(onCommit).toHaveBeenLastCalledWith(0);
  });

  it("takes euro amounts as they are typed on a euro voucher", async () => {
    const { page, lines } = renderLines({ lines: [{ ...rent, amount: "" }], currency: "EUR" }, shown);
    expect(screen.getByRole("columnheader", { name: "Amount (EUR)" })).toBeInTheDocument();
    await page.user.type(amount(1), "1200");
    fireEvent.blur(amount(1));
    expect(lines()[0].amount).toBe("1200");
    expect(screen.getByTestId("text-running-0")).toHaveTextContent("EUR 1200.00");
  });
});

/** The sheet ignores the pointer until its second render, after it has blocked the page behind it. */
async function openedSheet() {
  const sheet = await screen.findByRole("dialog");
  await waitFor(() => expect(sheet.style.pointerEvents).toBe("auto"));
  return within(sheet);
}

describe("Phone entry sheet", () => {
  it("adds a line, finds the account, and stores the amount and note on Done", async () => {
    const onCommit = vi.fn();
    const { page, lines } = renderLines({ lines: [rent], onCommit });
    await page.user.click(screen.getByTestId("mobile-add-entry-card"));
    const sheet = await openedSheet();
    await page.user.type(sheet.getByTestId("input-mobile-account-search"), "zzz");
    expect(sheet.getByText("No accounts match your search")).toBeInTheDocument();
    await page.user.clear(sheet.getByTestId("input-mobile-account-search"));
    await page.user.click(sheet.getByTestId("mobile-account-option-12"));
    expect(await screen.findByRole("dialog", { name: "Alpha Traders" })).toBeInTheDocument();
    await page.user.type(sheet.getByTestId("input-mobile-entry-amount"), "15");
    await page.user.type(sheet.getByTestId("input-mobile-entry-narration"), "Part payment");
    await page.user.click(sheet.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lines()[1]).toMatchObject({ accountId: 12, amount: "15.00", narration: "Part payment" });
    expect(onCommit).toHaveBeenCalledWith(1);
    expect(screen.getByTestId("mobile-entry-card-1")).toHaveTextContent("Part payment");
    await page.user.click(screen.getByTestId("mobile-remove-entry-1"));
    expect(lines()).toHaveLength(1);
  });

  it("opens with the line's own values, and clearing the amount leaves it blank", async () => {
    const { page, lines } = renderLines({ lines: [rent] });
    await page.user.click(screen.getByTestId("mobile-entry-card-0"));
    const field = (await openedSheet()).getByTestId("input-mobile-entry-amount");
    await waitFor(() => expect(field).toHaveValue("40.00"));
    await page.user.clear(field);
    await page.user.click(screen.getByTestId("button-mobile-entry-done"));
    expect(lines()[0].amount).toBe("");
  });

  it("changes nothing when the sheet is closed without Done", async () => {
    const { page, lines } = renderLines({ lines: [rent] });
    await page.user.click(screen.getByTestId("mobile-entry-card-0"));
    await page.user.type((await openedSheet()).getByTestId("input-mobile-entry-amount"), "9");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(lines()[0].amount).toBe("40.00");
  });
});
