/** Opening a saved voucher names every kind of account it can hold, on both sides, and in Kwacha as typed. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FakeApi } from "../fakeApi";
import { openVouchers as openJournal } from "./voucherJournalPage";
import { BANK, CASH, RENT, openVouchers } from "./voucherPaymentPage";

function accounts(api: FakeApi) {
  api.get("/api/suppliers", [{ id: 61, legalName: "Atlas Traders" }]);
  api.get("/api/customers", [{ id: 62, legalName: "Kitwe Shop" }]);
  api.get("/api/factory/suppliers", [{ id: 63, name: "Fibre Mill" }]);
  api.get("/api/employees", [{ id: 64, firstName: "Awa", lastName: "Diop" }]);
  api.get("/api/fixed-assets", [{ id: 65, name: "Forklift" }]);
}
const KINDS = [
  ["ledger", { ledgerAccountId: RENT.id }, RENT.name],
  ["bank", { bankAccountId: BANK.id }, BANK.bankName],
  ["supplier", { supplierId: 61 }, "Atlas Traders"],
  ["factory supplier", { factorySupplierId: 63 }, "Fibre Mill"],
  ["employee", { employeeId: 64 }, "Awa Diop"],
  ["fixed asset", { fixedAssetId: 65 }, "Forklift"],
  ["customer", { customerId: 62 }, "Kitwe Shop"],
] as const;
const line = (account: object, debitAmount: string, creditAmount: string, more: object = {}) => ({
  narration: "",
  debitAmount,
  creditAmount,
  ...account,
  ...more,
});
const saved = (voucherType: string, entries: unknown[], more: object = {}) => ({
  id: 88,
  voucherType,
  voucherNumber: "V-88",
  voucherDate: "2026-11-20",
  description: "Saved",
  optional: false,
  currency: "USD",
  effectiveDate: null,
  entries,
  ...more,
});

describe("a saved payment or receipt", () => {
  const open = (voucher: ReturnType<typeof saved>, tab = "payment") =>
    openVouchers({
      search: `?edit=88&tab=${tab}`,
      company: { companyType: "factory" },
      api: (api) => {
        accounts(api);
        api.get("/api/vouchers/88", voucher);
      },
    });

  it.each(KINDS)("names a %s that was paid", async (_kind, account, name) => {
    open(saved("Payment", [line({ ledgerAccountId: CASH.id }, "0", "40"), line(account, "40", "0")]));
    await waitFor(() => expect(screen.getByTestId("input-account-0")).toHaveValue(name));
    expect(screen.getByTestId("input-amount-0")).toHaveValue("40");
    expect(screen.getByTestId("input-pay-from")).toHaveValue(CASH.name);
  });

  it.each(KINDS)("names a %s that money came from", async (_kind, account, name) => {
    open(saved("Receipt", [line({ ledgerAccountId: CASH.id }, "40", "0"), line(account, "0", "40")]), "receipt");
    await waitFor(() => expect(screen.getByTestId("input-account-0")).toHaveValue(name));
    expect(screen.getByTestId("input-amount-0")).toHaveValue("40");
    expect(screen.getByTestId("input-receive-in")).toHaveValue(CASH.name);
  });

  it.each([
    ["Payment", "payment", "input-pay-from", "40", "0"],
    ["Receipt", "receipt", "input-receive-in", "0", "40"],
  ])(
    "a %s settled between a supplier and an employee keeps the supplier as its account",
    async (type, tab, field, debit, credit) => {
      open(saved(type, [line({ supplierId: 61 }, debit, credit), line({ employeeId: 64 }, credit, debit)]), tab);
      await waitFor(() => expect(screen.getByTestId("input-account-0")).toHaveValue("Awa Diop"));
      expect(screen.getByTestId(field)).toHaveValue("Atlas Traders");
    }
  );

  it("in Kwacha shows the typed amount and leaves the generated rounding line out", async () => {
    open(
      saved(
        "Payment",
        [
          line({ ledgerAccountId: CASH.id }, "0", "3.70", {
            transactionCurrency: "ZMW",
            transactionCreditAmount: "100",
          }),
          line({ ledgerAccountId: RENT.id }, "3.69", "0", {
            transactionCurrency: "ZMW",
            transactionDebitAmount: "100",
          }),
          line({ bankAccountId: BANK.id }, "0.01", "0", {
            transactionCurrency: "USD",
            narration: "Base currency rounding difference",
          }),
        ],
        { currency: "ZMW", exchangeRate: "27" }
      )
    );
    await waitFor(() => expect(screen.getByTestId("input-account-0")).toHaveValue(RENT.name));
    expect(screen.getByTestId("input-amount-0")).toHaveValue("100");
    expect(screen.queryByTestId("input-account-1")).toBeNull();
  });

  it("in CFA shows the typed amount, worked out from the rate on lines that kept only dollars", async () => {
    const cfa = { transactionCurrency: "CFA" };
    open(
      saved(
        "Payment",
        [
          line({ ledgerAccountId: CASH.id }, "0", "105", { ...cfa, transactionCreditAmount: "63000" }),
          line({ ledgerAccountId: RENT.id }, "100", "0", { ...cfa, transactionDebitAmount: "60000" }),
          line({ bankAccountId: BANK.id }, "5", "0"),
        ],
        { currency: "CFA", exchangeRate: "600" }
      )
    );
    await waitFor(() => expect(screen.getByTestId("input-amount-0")).toHaveValue("60000"));
    expect(screen.getByTestId("input-amount-1")).toHaveValue("3000");
    expect(screen.getByTestId("text-total-amount")).toHaveTextContent("CFA 63,000");
  });
});

describe("a saved journal", () => {
  const open = (voucher: ReturnType<typeof saved>) =>
    openJournal("journal", {
      edit: 88,
      company: { companyType: "factory" },
      api: (api) => {
        accounts(api);
        api.get("/api/ledger-accounts", [CASH, RENT]);
        api.get("/api/bank-accounts", [BANK]);
        api.get("/api/vouchers/:id", voucher);
      },
    });

  it("names every kind of account", async () => {
    open(
      saved("Journal", [
        ...KINDS.map(([, account]) => line(account, "10", "0")),
        line({ ledgerAccountId: CASH.id }, "0", "70"),
      ])
    );
    await waitFor(() => expect(screen.getByTestId("input-journal-account-7")).toHaveValue(CASH.name));
    expect(
      KINDS.map((_, index) => screen.getByTestId<HTMLInputElement>(`input-journal-account-${index}`).value)
    ).toEqual(KINDS.map(([, , name]) => name));
    expect(screen.getByRole("textbox", { name: "Amount, line 8" })).toHaveValue("70");
  });

  it("in Kwacha shows the typed amounts and leaves the generated rounding line out", async () => {
    const kwacha = { transactionCurrency: "ZMW" };
    open(
      saved(
        "Journal",
        [
          line({ ledgerAccountId: RENT.id }, "3.70", "0", { ...kwacha, transactionDebitAmount: "100" }),
          line({ ledgerAccountId: CASH.id }, "0", "3.71", { ...kwacha, transactionCreditAmount: "100" }),
          line({ ledgerAccountId: RENT.id }, "0.01", "0", {
            transactionCurrency: "USD",
            narration: "Base currency rounding difference",
          }),
        ],
        { currency: "ZMW", exchangeRate: "27" }
      )
    );
    await waitFor(() => expect(screen.getByTestId("input-journal-account-1")).toHaveValue(CASH.name));
    expect(screen.getByRole("textbox", { name: "Amount, line 1" })).toHaveValue("100");
    expect(screen.getByRole("textbox", { name: "Amount, line 2" })).toHaveValue("100");
    expect(screen.queryByTestId("input-journal-account-2")).toBeNull();
  });

  it("in CFA is saved again with the amounts it was typed with", async () => {
    const cfa = { transactionCurrency: "CFA" };
    const page = openJournal("journal", {
      edit: 88,
      company: { companyType: "factory" },
      api: (api) => {
        accounts(api);
        api.get("/api/ledger-accounts", [CASH, RENT]);
        api.patch("/api/vouchers/:id/journal", { id: 88 });
        api.get(
          "/api/vouchers/:id",
          saved(
            "Journal",
            [
              line({ ledgerAccountId: RENT.id }, "100", "0", { ...cfa, transactionDebitAmount: "60000" }),
              line({ ledgerAccountId: CASH.id }, "0", "100", { ...cfa, transactionCreditAmount: "60000" }),
            ],
            { currency: "CFA", exchangeRate: "600" }
          )
        );
      },
    });
    await waitFor(() => expect(screen.getByTestId("input-journal-account-1")).toHaveValue(CASH.name));
    expect(screen.getByRole("textbox", { name: "Amount, line 2" })).toHaveValue("60000");
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/88/journal")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/88/journal")[0]).toMatchObject({
      currency: "CFA",
      exchangeRate: "600",
      entries: [
        { type: "DR", amount: "60000" },
        { type: "CR", amount: "60000" },
      ],
    });
  });
});
