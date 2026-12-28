/**
 * A saved voucher opens with its accounts and items named even when this browser's lists are
 * older than they are, or have not arrived: the names saved with the voucher are used.
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FakeApi } from "../fakeApi";
import { openAdjustmentForm } from "../stockadjust/stockAdjustmentPage";
import { MAIN, WAREHOUSE, openTransferForm } from "../stocktransfer/stockTransferPage";
import { openVouchers as openJournal } from "./voucherJournalPage";
import { openVouchers as openPayment } from "./voucherPaymentPage";

const LISTS = [
  "/api/ledger-accounts",
  "/api/bank-accounts",
  "/api/suppliers",
  "/api/customers",
  "/api/factory/suppliers",
  "/api/employees",
  "/api/fixed-assets",
];
type ListState = "missing the accounts" | "still loading";
const STATES: ListState[] = ["missing the accounts", "still loading"];

function lists(api: FakeApi, state: ListState) {
  for (const path of LISTS) {
    // A bank line shows its bank, so only the bank list is waited for.
    const pending = state === "still loading" && path !== "/api/bank-accounts";
    api.get(path, pending ? () => new Promise<never>(() => undefined) : []);
  }
}

const LINES = [
  [{ ledgerAccountId: 501, accountName: "New Rent" }, "New Rent"],
  [{ bankAccountId: 502, bankAccountName: "New Bank" }, "New Bank"],
  [{ supplierId: 503, supplierName: "New Trader" }, "New Trader"],
  [{ factorySupplierId: 504, factorySupplierName: "New Mill" }, "New Mill"],
  [{ employeeId: 505, employeeFirstName: "Awa", employeeLastName: null }, "Awa"],
  [{ fixedAssetId: 506, fixedAssetName: "New Truck" }, "New Truck"],
  [{ customerId: 507, customerName: "New Shop" }, "New Shop"],
] as const;
const CASH = { ledgerAccountId: 500, accountName: "New Cash" };
const line = (account: object, debitAmount: string, creditAmount: string) => ({
  narration: "",
  ...account,
  debitAmount,
  creditAmount,
});
const saved = (voucherType: string, entries: unknown[]) => ({
  id: 88,
  voucherType,
  voucherNumber: "V-88",
  voucherDate: "2026-11-20",
  description: "Saved",
  optional: false,
  currency: "USD",
  effectiveDate: null,
  entries,
});

describe.each(STATES)("opening a saved voucher while the account lists are %s", (state) => {
  it("shows every journal line", async () => {
    openJournal("journal", {
      edit: 88,
      company: { companyType: "factory" },
      api: (api) => {
        lists(api, state);
        api.get(
          "/api/vouchers/:id",
          saved("Journal", [...LINES.map(([account]) => line(account, "10", "0")), line(CASH, "0", "70")])
        );
      },
    });
    await waitFor(() => expect(screen.getByTestId("input-journal-account-7")).toHaveValue("New Cash"));
    expect(
      LINES.map((_, index) => screen.getByTestId<HTMLInputElement>(`input-journal-account-${index}`).value)
    ).toEqual(LINES.map(([, name]) => name));
  });

  it.each([
    ["Payment", "payment", "input-pay-from"],
    ["Receipt", "receipt", "input-receive-in"],
  ])("shows every %s line and its cash account", async (type, tab, field) => {
    const side = (account: object, paid: boolean, amount: string) =>
      paid === (type === "Payment") ? line(account, amount, "0") : line(account, "0", amount);
    openPayment({
      search: `?edit=88&tab=${tab}`,
      company: { companyType: "factory" },
      api: (api) => {
        lists(api, state);
        api.get(
          "/api/vouchers/88",
          saved(type, [side(CASH, false, "70"), ...LINES.map(([account]) => side(account, true, "10"))])
        );
      },
    });
    await waitFor(() => expect(screen.getByTestId("input-account-6")).toHaveValue("New Shop"));
    expect(LINES.map((_, index) => screen.getByTestId<HTMLInputElement>(`input-account-${index}`).value)).toEqual(
      LINES.map(([, name]) => name)
    );
    expect(screen.getByTestId(field)).toHaveValue("New Cash");
  });
});

describe("opening a saved stock voucher whose item is newer than the item list", () => {
  it("names the item of a stock transfer", async () => {
    const item = { stockItemId: 909, sourceLocationId: WAREHOUSE.id, quantity: "3", rate: "1" };
    openTransferForm(
      { voucherIdToEdit: 90 },
      {
        api: (api) => {
          api.get("/api/vouchers/:id", {
            id: 90,
            voucherDate: "2026-11-20",
            transferData: { items: [{ ...item, stockItemName: "New Flour", stockItemCode: "FLR" }] },
          });
          api.get("/api/stock-transfers", { id: 5, destinationLocationId: MAIN.id, items: [item] });
        },
      }
    );
    await waitFor(() => expect(screen.getByTestId("input-item-name-0")).toHaveValue("New Flour"));
  });

  it("names the item of a production or consumption voucher", async () => {
    const item = { stockItemId: 909, quantity: "2", rate: "30" };
    openAdjustmentForm({
      voucherIdToEdit: 55,
      api: (api) => {
        api.get("/api/vouchers/:id", {
          id: 55,
          voucherDate: "2026-11-20",
          adjustmentData: { items: [{ ...item, stockItemName: "New Flour", stockItemCode: "FLR" }] },
        });
        api.get("/api/stock-adjustments", { id: 9, locationId: WAREHOUSE.id, items: [item] });
      },
    });
    await waitFor(() => expect(screen.getByTestId("input-adjustment-item-0")).toHaveValue("New Flour"));
  });
});
