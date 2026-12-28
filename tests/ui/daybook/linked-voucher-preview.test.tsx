/** A voucher opened by link (/daybook?viewVoucherId=…): only in its own company, with names, currencies and a way back. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DaybookLinkedVoucherPreview } from "@/pages/daybook/DaybookVoucherPreview";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { entry, voucher } from "./daybookFixtures";

const LINK = "/daybook?viewVoucherId=5&companyId=30&from=journal";
function open(options: RenderPageOptions = {}) {
  return renderPage(<DaybookLinkedVoucherPreview />, {
    route: LINK,
    ...options,
    company: { id: 30, ...options.company },
    api: (api) => {
      api.get("/api/vouchers/5", { ...voucher(5, "Journal", "300"), companyId: 30 });
      api.get("/api/employees", [{ id: 2, firstName: "Awa", lastName: "Diop" }]);
      api.get("/api/ledger-accounts", [{ id: 3, name: "Fuel" }]);
      api.get("/api/bank-accounts", [{ id: 4, name: "Ecobank" }]);
      api.get("/api/vouchers/5/view-entries", {
        entries: [
          entry(1, "Unknown Account", "100", "0", {
            employeeId: 2,
            transactionCurrency: "CFA",
            transactionDebitAmount: "60000",
          }),
          entry(2, "", "200", "0", {
            ledgerAccountId: 3,
            transactionCurrency: "ZMW",
            transactionDebitAmount: "5400.5",
          }),
          entry(3, "", "0", "250", {
            bankAccountId: 4,
            transactionCurrency: "EUR",
            transactionCreditAmount: "230.5",
          }),
          entry(4, "", "0", "50", { transactionCurrency: "USD", transactionCreditAmount: "50" }),
        ],
      });
      options.api?.(api);
    },
  });
}
const dialog = () => screen.findByRole("dialog", { name: "Voucher Details" });

describe("a linked voucher", () => {
  it("names each account from its own list and shows the currency it was entered in", async () => {
    open();
    expect((await screen.findByText("Awa Diop")).closest("tr")).toHaveTextContent("CFA 60,000");
    const box = await dialog();
    expect((await within(box).findByText("Fuel")).closest("tr")).toHaveTextContent("K5,400.50");
    expect((await within(box).findByText("Ecobank")).closest("tr")).toHaveTextContent("EUR 230.50");
    expect(within(box).getByText("Unknown Account").closest("tr")).not.toHaveTextContent("USD");
  });

  it("loads only the directory needed for a missing name", async () => {
    const page = open({
      api: (api) =>
        api.get("/api/vouchers/5/view-entries", {
          entries: [
            entry(1, "Cash", "300", "0", { ledgerAccountId: 3 }),
            entry(2, "Unknown Account", "0", "300", { bankAccountId: 4 }),
          ],
        }),
    });
    await screen.findByText("Ecobank");
    expect(page.api.callsTo("GET", "/api/ledger-accounts")).toEqual([]);
    expect(page.api.callsTo("GET", "/api/employees")).toEqual([]);
  });

  it("closes back to the page it was opened over", async () => {
    const page = open();
    await dialog();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(page.path()).toBe("/daybook?from=journal"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("can be read again after a failure", async () => {
    const page = open({ api: (api) => api.get("/api/vouchers/5", respond(400, { message: "no" })) });
    expect(await screen.findByText("Could not load voucher details.")).toBeInTheDocument();
    page.api.get("/api/vouchers/5", { ...voucher(5, "Journal", "300"), companyId: 30 });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Fuel")).toBeInTheDocument();
  });

  it("is refused when the server answers with another company's voucher", async () => {
    const page = open({ api: (api) => api.get("/api/vouchers/5", { ...voucher(5, "Journal", "300"), companyId: 31 }) });
    expect(await screen.findByText("Could not load voucher details.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/vouchers/5/view-entries")).toEqual([]);
  });

  it.each([
    ["the link is for another company", "/daybook?viewVoucherId=5&companyId=31"],
    ["the link has no company", "/daybook?viewVoucherId=5"],
    ["the voucher number is not a number", "/daybook?viewVoucherId=x&companyId=30"],
  ])("does not open when %s", async (_reason, route) => {
    const page = open({ route });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(page.api.callsTo("GET", "/api/vouchers/5")).toEqual([]);
  });

  it.each([
    ["erp", "/vouchers"],
    ["properties", "/properties/vouchers"],
    ["factory", "/factory/vouchers"],
  ] as const)("is edited in the %s voucher page", async (companyType, base) => {
    const page = open({ company: { companyType }, role: "Admin" });
    await page.user.click(await screen.findByRole("button", { name: /Edit/ }));
    expect(page.path().startsWith(`${base}?edit=5`)).toBe(true);
  });

  it("filters a sale's lines with one key, but not with Ctrl held", async () => {
    const sale = (id: number, name: string, profit: string) =>
      entry(id, "Stock", "0", "0", { stockItemName: name, stockItemId: id, isStockItem: true, quantity: "1", profit });
    const page = open({
      api: (api) => {
        api.get("/api/vouchers/5", { ...voucher(5, "Sales", "20"), companyId: 30 });
        api.get("/api/vouchers/5/view-entries", { entries: [sale(8, "Shirt", "4"), sale(9, "Shoes", "-1")] });
      },
    });
    await screen.findByText("Shirt");
    await page.user.keyboard("{Control>}l{/Control}");
    expect(screen.getByText("Shirt")).toBeInTheDocument();
    await page.user.keyboard("l");
    expect(screen.queryByText("Shirt")).toBeNull();
    expect(screen.getByText("Shoes")).toBeInTheDocument();
  });
});
