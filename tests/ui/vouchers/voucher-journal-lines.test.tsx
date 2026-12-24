/** Journal lines: keyboard movement, account search, phone cards, automatic credit amount and export. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { fill, menu } from "../pageControls";
import { BANK, CASH, RENT, openVouchers, pickAccount, setAmount, setType } from "./voucherJournalPage";

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  files = captureDownloads();
});
afterEach(() => files.restore());

const account = (line: number) => screen.getByTestId(`input-journal-account-${line}`);
const amount = (line: number) => screen.getByTestId(`input-journal-amount-${line}`);
const typeOf = (line: number) => screen.getByTestId(`input-journal-type-${line}`);

async function sheet(index: number) {
  const { read, utils } = await import("@/lib/excelHelper");
  const book = await read(await files.files[index].blob.arrayBuffer(), { type: "array" });
  return utils.sheet_to_json(book.Sheets[book.SheetNames[0]]);
}

describe("journal lines", () => {
  it("fills a new credit line with what is missing, also above a thousand", async () => {
    const page = openVouchers("journal");
    await pickAccount(page, 0, RENT.name);
    await setAmount(page, 0, "1500.25");
    await page.user.click(screen.getByTestId("button-journal-add-row"));
    await setType(page, 1, "CR");
    await pickAccount(page, 1, CASH.name);
    expect(screen.getByText("Balanced")).toBeInTheDocument();
    page.api.post("/api/vouchers/journal", { voucher: { id: 5 } });
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/journal")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers/journal")[0]).toMatchObject({
      entries: [{ amount: "1500.25" }, { type: "CR", amount: "1500.25" }],
    });
  });

  it("moves between the cells with the keyboard and adds a line from the last amount", async () => {
    const page = openVouchers("journal");
    await screen.findByTestId("input-journal-amount-0");
    amount(0).focus();
    await page.user.keyboard("{Enter}");
    await waitFor(() => expect(typeOf(1)).toHaveFocus());
    fireEvent.keyDown(typeOf(1), { key: "ArrowUp" });
    await waitFor(() => expect(typeOf(0)).toHaveFocus());
    fireEvent.keyDown(typeOf(0), { key: "ArrowDown" });
    await waitFor(() => expect(typeOf(1)).toHaveFocus());
    fireEvent.keyDown(typeOf(1), { key: "ArrowLeft" });
    await waitFor(() => expect(amount(1)).toHaveFocus());
    fireEvent.keyDown(amount(1), { key: "ArrowUp" });
    await waitFor(() => expect(amount(0)).toHaveFocus());
    fireEvent.keyDown(amount(0), { key: "ArrowDown" });
    await waitFor(() => expect(amount(1)).toHaveFocus());
    fireEvent.keyDown(amount(0), { key: "ArrowRight" });
    await waitFor(() => expect(typeOf(1)).toHaveFocus());
    fireEvent.keyDown(typeOf(1), { key: "Tab" });
    await waitFor(() => expect(account(1)).toHaveFocus());
    fireEvent.keyDown(account(1), { key: "ArrowRight" });
    await waitFor(() => expect(amount(1)).toHaveFocus());
    fireEvent.keyDown(amount(1), { key: "ArrowLeft" });
    await waitFor(() => expect(account(1)).toHaveFocus());
  });

  it("picks the highlighted account with Enter", async () => {
    const page = openVouchers("journal");
    await page.user.click(await screen.findByTestId("input-journal-account-0"));
    await screen.findByTestId("journal-account-option-3");
    await page.user.keyboard("{ArrowUp}{ArrowDown}{ArrowDown}{Enter}");
    await waitFor(() => expect(account(0)).toHaveValue(BANK.bankName));
    expect(screen.queryByTestId("input-journal-sidebar-search")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("searches in the account panel, and closes it", async () => {
    const page = openVouchers("journal");
    await page.user.click(await screen.findByTestId("input-journal-account-0"));
    const search = await screen.findByTestId("input-journal-sidebar-search");
    await page.user.type(search, "nothing like this");
    expect(screen.queryByTestId("journal-account-option-0")).toBeNull();
    await page.user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
    expect(account(0)).toHaveValue("nothing like this");
    await page.user.clear(search);
    await page.user.type(search, "s");
    await page.user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
    await waitFor(() => expect(screen.queryByTestId("input-journal-sidebar-search")).toBeNull());
    await page.user.click(account(0));
    await page.user.click(await screen.findByTestId("button-close-account-sidebar"));
    expect(screen.queryByTestId("input-journal-sidebar-search")).toBeNull();
  });

  it("finds suppliers and customers beyond the loaded list, by searching the server", async () => {
    const page = openVouchers("journal", {
      api: (api) => {
        api.get("/api/suppliers", (request) =>
          request.query.get("search") ? [{ id: 71, code: "S71", legalName: "Zeta Mills" }] : []
        );
        api.get("/api/customers", (request) =>
          request.query.get("search") ? [{ id: 72, code: "C72", legalName: "Zeta Retail" }] : []
        );
      },
    });
    const field = await screen.findByTestId("input-journal-account-0");
    await page.user.click(field);
    await page.user.type(field, "zeta");
    await waitFor(() => expect(screen.getByTestId("journal-account-option-1")).toHaveTextContent("Zeta Retail"));
    await page.user.click(screen.getByTestId("journal-account-option-0"));
    expect(field).toHaveValue("Zeta Mills");
    expect(page.api.callsTo("GET", "/api/suppliers").some((call) => call.query.get("search") === "zeta")).toBe(true);
  });

  it("offers the same lines as cards for phones", async () => {
    const page = openVouchers("journal", {
      api: (api) =>
        api.get("/api/accounts/voucher-sidebar", [{ id: CASH.id, type: "ledger", name: CASH.name, balance: 100 }]),
    });
    const card = within(await screen.findByTestId("journal-entry-card-0"));
    await page.user.click(card.getByTestId("input-journal-account-mobile-0"));
    await page.user.type(card.getByTestId("input-journal-account-mobile-0"), "cash");
    await page.user.click(await card.findByRole("button", { name: /Cash in Hand/ }));
    fill("input-journal-amount-mobile-0", "30");
    fireEvent.blur(screen.getByTestId("input-journal-amount-mobile-0"));
    fill("input-journal-narration-mobile-0", "float");
    expect(card.getByText(/New Bal/)).toHaveTextContent("$ 130 Dr");
    await page.user.click(screen.getByTestId("input-journal-type-mobile-0"));
    await page.user.click(await screen.findByRole("option", { name: "CR" }));
    expect(card.getByText(/New Bal/)).toHaveTextContent("$ 70 Dr");
    expect(screen.getByText(/DR\/CR mismatch/)).toHaveTextContent("$ 30");
    await page.user.click(screen.getByTestId("button-journal-add-row-mobile"));
    await page.user.click(await screen.findByTestId("button-journal-remove-mobile-0"));
    expect(screen.queryByTestId("journal-entry-card-1")).toBeNull();
    expect(screen.getByTestId("input-journal-narration-0")).toHaveValue("");
  });

  it("exports the summary and the lines", async () => {
    const page = openVouchers("journal");
    await pickAccount(page, 0, RENT.name);
    expect(screen.getByTestId("button-export-journal-voucher")).toBeDisabled();
    await setAmount(page, 0, "12.5");
    fill("input-journal-date", "2026-11-05");
    await page.user.click(screen.getByTestId("button-journal-add-row"));
    await setType(page, 1, "CR");
    await pickAccount(page, 1, CASH.name);
    await menu(page, "button-export-journal-voucher", "export-journal-summary");
    await waitFor(() => expect(files.files).toHaveLength(1));
    expect(await sheet(0)).toEqual([
      expect.objectContaining({
        Date: "2026-11-05",
        "Total Debit": "12.50",
        "Total Credit": "12.50",
        Optional: "No",
      }),
    ]);
    await menu(page, "button-export-journal-voucher", "export-journal-detailed");
    await waitFor(() => expect(files.files).toHaveLength(2));
    expect(await sheet(1)).toMatchObject([
      { "DR/CR": "DR", Account: RENT.name, Amount: "12.50" },
      { "DR/CR": "CR", Account: CASH.name, Amount: "12.50" },
    ]);
  });

  it("keeps an amount typed on a phone card in the voucher's currency and shows the balance it leads to", async () => {
    openVouchers("journal", {
      currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" },
      api: (api) =>
        api.get("/api/accounts/voucher-sidebar", [{ id: CASH.id, type: "ledger", name: CASH.name, balance: 100 }]),
    });
    const card = within(await screen.findByTestId("journal-entry-card-0"));
    fireEvent.focus(card.getByTestId("input-journal-account-mobile-0"));
    fill("input-journal-account-mobile-0", "cash");
    fireEvent.mouseDown(await card.findByRole("button", { name: /Cash in Hand/ }));
    fill("input-journal-amount-mobile-0", "30000");
    fireEvent.blur(screen.getByTestId("input-journal-amount-mobile-0"));
    expect(screen.getByTestId("input-journal-amount-mobile-0")).toHaveValue("30000");
    // 100 USD + 30,000 CFA at 600 = 150 USD, shown in CFA.
    await waitFor(() => expect(card.getByText(/CFA 90,000/)).toBeInTheDocument());
  });
});
