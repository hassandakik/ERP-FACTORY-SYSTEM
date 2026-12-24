/** Payments, receipts and journals typed in a factory company: new accounts by name, drafts, and refused saves. */
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { respond, type RenderPageOptions } from "../pageHarness";
import { answer } from "../pageControls";
import { CASH, RENT, chooseSourceAccount, openVouchers, saveVoucher } from "./voucherPaymentPage";
import {
  RENT as JOURNAL_RENT,
  CASH as JOURNAL_CASH,
  openVouchers as openJournal,
  pickAccount,
  setAmount,
  setType,
} from "./voucherJournalPage";

beforeEach(() => localStorage.clear());

describe("an account typed by name in a factory payment", () => {
  const open = (api?: RenderPageOptions["api"]) =>
    openVouchers({ appMode: "factory", company: { companyType: "factory" }, role: "Admin", api });
  async function typeAccount(name: string, api?: RenderPageOptions["api"]) {
    const page = open(api);
    await chooseSourceAccount(page, "Main");
    const field = screen.getByTestId("input-account-0");
    await page.user.click(field);
    await page.user.type(field, `${name}{Enter}`);
    return { page, field };
  }

  it("is created as an indirect expense and put on the line", async () => {
    const { page, field } = await typeAccount("Forklift Repair", (api) => {
      api.post("/api/ledger-accounts", { id: 99, name: "Forklift Repair", code: "6200" });
      api.post("/api/vouchers/payment-receipt", { id: 5 });
      api.post("/api/factory/vouchers/payment-receipt", { id: 5 });
    });
    await waitFor(() =>
      expect(page.sent("POST", "/api/ledger-accounts")).toEqual([
        { name: "Forklift Repair", accountType: "Indirect Expense", companyId: 1 },
      ])
    );
    expect(await screen.findByText('"Forklift Repair" created as Indirect Expense.')).toBeInTheDocument();
    expect(field).toHaveValue("Forklift Repair");
    await page.user.type(screen.getByTestId("input-amount-0"), "20");
    await saveVoucher(page);
    await waitFor(() =>
      expect(page.writes().at(-1)?.body).toMatchObject({ entries: [{ accountId: 99, amount: "20" }] })
    );
  });

  it("is reused when it exists, whatever its capitals", async () => {
    const { page, field } = await typeAccount("office rent");
    await waitFor(() => expect(field).toHaveValue(RENT.name));
    expect(page.writes()).toEqual([]);
  });

  it("says why it could not be created", async () => {
    await typeAccount("Forklift Repair", (api) =>
      api.post("/api/ledger-accounts", respond(409, { message: "Name is taken" }))
    );
    expect(await screen.findByText("Name is taken")).toBeInTheDocument();
    expect(screen.getByTestId("input-pay-from")).toHaveValue(CASH.name);
  });
});

describe("a journal", () => {
  async function balanced(page: ReturnType<typeof openJournal>) {
    await pickAccount(page, 0, JOURNAL_RENT.name);
    await setAmount(page, 0, "75");
    await page.user.click(screen.getByTestId("button-journal-add-row"));
    await setType(page, 1, "CR");
    await pickAccount(page, 1, JOURNAL_CASH.name);
  }

  it.each([
    ["confirm", true],
    ["cancel", false],
  ] as const)("that is an owner withdrawal asks how to post it: %s", async (choice, template) => {
    const page = openJournal("journal", {
      confirmHost: true,
      api: (api) =>
        api.post("/api/vouchers/journal", ({ body }) =>
          body && typeof body === "object" && "goldenCoastOwnerWithdrawalTemplate" in body
            ? { voucher: { id: 5 } }
            : respond(409, { code: "GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM", message: "This looks like a withdrawal" })
        ),
    });
    await balanced(page);
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    expect(await screen.findByText("This looks like a withdrawal")).toBeInTheDocument();
    await answer(page, choice === "confirm" ? "Use template" : "Post as entered");
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/journal")).toHaveLength(2));
    expect(page.sent("POST", "/api/vouchers/journal")[1]).toMatchObject({
      goldenCoastOwnerWithdrawalTemplate: template,
    });
    expect(await screen.findByText("Journal voucher created successfully")).toBeInTheDocument();
  });

  it("moves with the arrow keys from an amount to its neighbours", async () => {
    const page = openJournal("journal");
    await balanced(page);
    const amount = (line: number) => screen.getByTestId(`input-journal-amount-${line}`);
    await page.user.click(amount(0));
    await page.user.keyboard("{ArrowDown}");
    await waitFor(() => expect(amount(1)).toHaveFocus());
    await page.user.keyboard("{ArrowUp}");
    await waitFor(() => expect(amount(0)).toHaveFocus());
    await page.user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByTestId("input-journal-type-1")).toHaveFocus());
    await page.user.click(amount(1));
    await page.user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(screen.getByTestId("input-journal-account-1")).toHaveFocus());
  });
});
