/**
 * Journal tab of the Vouchers page: build a balanced journal line by line, see
 * the debit/credit totals, and post it; unbalanced or one-sided journals are
 * refused before anything is sent.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { CASH, RENT, openVouchers, pickAccount, setAmount, setType, total } from "./voucherJournalPage";

async function twoLineJournal(page: ReturnType<typeof openVouchers>, debit: string, credit: string) {
  await pickAccount(page, 0, RENT.name);
  await setAmount(page, 0, debit);
  await page.user.click(screen.getByTestId("button-journal-add-row"));
  await setType(page, 1, "CR");
  await pickAccount(page, 1, CASH.name);
  await setAmount(page, 1, credit);
}

describe("Journal voucher", () => {
  it("opens empty and balanced at zero", async () => {
    openVouchers("journal");
    expect(await screen.findByText("New Journal Entry")).toBeInTheDocument();
    expect(total("Total Debit")).toBe("$ 0");
    expect(total("Total Credit")).toBe("$ 0");
    expect(screen.getByText("Balanced")).toBeInTheDocument();
  });

  it("totals debits and credits and shows how far apart they are", async () => {
    const page = openVouchers("journal");
    await twoLineJournal(page, "150", "100");
    expect(total("Total Debit")).toBe("$ 150");
    expect(total("Total Credit")).toBe("$ 100");
    expect(screen.getAllByText(/Off by \$ 50$/).length).toBeGreaterThan(0);
  });

  it("posts a balanced journal with the exact request", async () => {
    const page = openVouchers("journal", {
      api: (api) => api.post("/api/vouchers/journal", { voucher: { id: 300, voucherNumber: "JV-300" } }),
    });
    await twoLineJournal(page, "120.50", "120.50");
    await page.user.type(screen.getByTestId("input-journal-notes"), "November rent");
    const date = (screen.getByTestId("input-journal-date") as HTMLInputElement).value;
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));

    await waitFor(() => expect(page.sent("POST", "/api/vouchers/journal")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers/journal")[0]).toEqual({
      clientRequestId: expect.any(String),
      voucherDate: date,
      entries: [
        {
          type: "DR",
          accountType: "ledger",
          accountId: RENT.id,
          accountName: RENT.name,
          amount: "120.50",
        },
        {
          type: "CR",
          accountType: "ledger",
          accountId: CASH.id,
          accountName: CASH.name,
          amount: "120.50",
          narration: "",
        },
      ],
      notes: "November rent",
      optional: false,
      currency: "USD",
      effectiveDate: null,
    });
    expect(await screen.findByText("Journal voucher created successfully")).toBeInTheDocument();
  });

  it("will not save while debits and credits differ", async () => {
    const page = openVouchers("journal");
    await twoLineJournal(page, "150", "100");
    const save = screen.getByTestId("button-save-journal-voucher");
    expect(save).toBeDisabled();
    await page.user.click(save);
    expect(page.writes()).toEqual([]);
  });

  it("will not save a one-sided journal", async () => {
    const page = openVouchers("journal");
    await pickAccount(page, 0, RENT.name);
    await setAmount(page, 0, "40");
    expect(total("Total Debit")).toBe("$ 40");
    expect(screen.getByTestId("button-save-journal-voucher")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("asks for an account and amount on an empty line", async () => {
    const page = openVouchers("journal");
    await page.user.click(await screen.findByTestId("button-save-journal-voucher"));
    expect((await screen.findAllByText("Please select an account")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Amount required").length).toBeGreaterThan(0);
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused post", async () => {
    const page = openVouchers("journal", {
      api: (api) => api.post("/api/vouchers/journal", respond(422, { message: "Accounting period is closed" })),
    });
    await twoLineJournal(page, "10", "10");
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("Accounting period is closed")).toBeInTheDocument();
  });
});
