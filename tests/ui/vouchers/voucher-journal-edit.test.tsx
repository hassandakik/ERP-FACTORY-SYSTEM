/**
 * Editing a saved journal from the Vouchers page (`?tab=journal&edit=<id>`), and
 * what the journal tab shows when its accounts cannot load or the user may not
 * change the voucher.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { BANK, RENT, openVouchers, setAmount, total } from "./voucherJournalPage";

const SAVED = {
  id: 55,
  voucherNumber: "JV-55",
  voucherType: "Journal",
  voucherDate: "2026-11-20",
  currency: "USD",
  description: "Office rent",
  optional: false,
  effectiveDate: null,
  editVersion: "version-55-loaded",
  entries: [
    { ledgerAccountId: RENT.id, debitAmount: "75.00", creditAmount: "0", narration: "November" },
    { bankAccountId: BANK.id, debitAmount: "0", creditAmount: "75.00", narration: "" },
  ],
};

function openSaved(extra: Parameters<typeof openVouchers>[1] = {}) {
  return openVouchers("journal", {
    edit: SAVED.id,
    ...extra,
    api: (api) => {
      api.get("/api/vouchers/:id", SAVED);
      extra.api?.(api);
    },
  });
}

async function loaded() {
  await screen.findByText("#JV-55");
  await waitFor(() => expect(screen.getByTestId("input-journal-account-1")).toHaveValue(BANK.bankName));
}

describe("Editing a journal", () => {
  it("loads the saved lines, amounts and notes", async () => {
    openSaved();
    await loaded();
    expect(screen.getByTestId("input-journal-account-0")).toHaveValue(RENT.name);
    expect(screen.getByRole("textbox", { name: "Amount, line 1" })).toHaveValue("75");
    expect(screen.getByRole("textbox", { name: "Narration, line 1" })).toHaveValue("November");
    expect(screen.getByTestId("input-journal-notes")).toHaveValue("Office rent");
    expect(screen.getByTestId("input-journal-date")).toHaveValue("2026-11-20");
    expect(total("Total Debit")).toBe("$ 75");
    expect(total("Total Credit")).toBe("$ 75");
  });

  it("sends the changed lines to the journal editor", async () => {
    const page = openSaved({ api: (api) => api.patch("/api/vouchers/:id/journal", { voucher: { id: 55 } }) });
    await loaded();
    await setAmount(page, 0, "80");
    await setAmount(page, 1, "80");
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/55/journal")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/55/journal")[0]).toMatchObject({
      voucherDate: "2026-11-20",
      notes: "Office rent",
      entries: [
        { type: "DR", accountType: "ledger", accountId: RENT.id, amount: "80", narration: "November" },
        { type: "CR", accountType: "bank", accountId: BANK.id, amount: "80", narration: "" },
      ],
    });
    expect(page.sent("POST", "/api/vouchers/journal")).toEqual([]);
    expect(await screen.findByText("Journal voucher updated successfully")).toBeInTheDocument();
  });

  it("sends the version it loaded and explains a save refused as stale", async () => {
    const stale = { code: "STALE_DOCUMENT", message: "Someone else saved this document after you opened it." };
    const page = openSaved({ api: (api) => api.patch("/api/vouchers/:id/journal", respond(409, stale)) });
    await loaded();
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));

    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/55/journal")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/55/journal")[0]).toMatchObject({ expectedVersion: "version-55-loaded" });
    expect(
      await screen.findByText(
        "Someone else saved this document after you opened it. Reload it to see their changes, then make your edit again."
      )
    ).toBeInTheDocument();
  });

  it("does not let a Create Only user change a saved journal", async () => {
    const page = openSaved({ role: "Create Only" });
    await loaded();
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    expect(
      await screen.findByText(
        "This action is not available to Create Only users. You can add approved new records, but not change existing ones."
      )
    ).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("reports a refusal from the server", async () => {
    const page = openSaved({
      role: "View Only",
      api: (api) => api.patch("/api/vouchers/:id/journal", respond(403, { message: "View Only users cannot edit" })),
    });
    await loaded();
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("View Only users cannot edit")).toBeInTheDocument();
  });
});

describe("Journal tab accounts", () => {
  it("offers a retry when the account lists cannot load", async () => {
    const page = openVouchers("journal", {
      api: (api) => api.get("/api/bank-accounts", respond(500, { message: "down" })),
    });
    expect(await screen.findByText("Voucher accounts unavailable")).toBeInTheDocument();
    page.api.get("/api/bank-accounts", [BANK]);
    await page.user.click(screen.getByRole("button", { name: "Retry account data" }));
    await waitFor(() => expect(screen.queryByText("Voucher accounts unavailable")).toBeNull());
  });

  it("finds accounts by name in the account panel", async () => {
    const page = openVouchers("journal");
    const input = await screen.findByTestId("input-journal-account-0");
    await page.user.click(input);
    await page.user.type(input, "cash");
    const panel = (await screen.findByRole("heading", { name: "Search Accounts" })).closest(
      "[class*='voucher-journal-account-panel']"
    ) as HTMLElement;
    await waitFor(() => expect(within(panel).getAllByRole("button", { name: /^Cash in Hand/ })).toHaveLength(1));
    expect(within(panel).queryByRole("button", { name: /^Rent Expense/ })).toBeNull();
  });
});
