/** A journal typed in Kwacha: it needs the approved rate of its own date, and is refused without one. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FakeResponse } from "../fakeApi";
import { respond } from "../pageHarness";
import { fill } from "../pageControls";
import { CASH, RENT, openVouchers, pickAccount, setAmount, setType, total } from "./voucherJournalPage";

async function kwachaJournal(rate: (asOf: string | null) => { rate: string } | FakeResponse) {
  const page = openVouchers("journal", {
    currency: { base: "USD", display: "ZMW", rate: 27, selected: "ZMW" },
    api: (api) => {
      api.get("/api/exchange-rates/latest", ({ query }) => rate(query.get("asOf")));
      api.post("/api/vouchers/journal", { voucher: { id: 5 } });
    },
  });
  // Credit first, so neither amount is filled in for us and each is typed and left once.
  await screen.findByTestId("input-journal-account-0");
  await setType(page, 0, "CR");
  await pickAccount(page, 0, CASH.name);
  await setAmount(page, 0, "100");
  await page.user.click(screen.getByTestId("button-journal-add-row"));
  await pickAccount(page, 1, RENT.name);
  await setAmount(page, 1, "100");
  await page.user.click(screen.getByTestId("input-journal-notes"));
  return page;
}

describe("a Kwacha journal", () => {
  it("shows the approved rate of the voucher's own date", async () => {
    await kwachaJournal((asOf) => ({ rate: asOf === "2026-11-05" ? "26.5" : "27" }));
    const rate = () => screen.getByTestId("zmw-locked-journal-rate").parentElement;
    await waitFor(() => expect(rate()?.querySelector("input")).toHaveValue("27"));
    expect(screen.getByText("Approved rate for voucher date (locked)")).toBeInTheDocument();
    fill("input-journal-date", "2026-11-05");
    await waitFor(() => expect(rate()?.querySelector("input")).toHaveValue("26.5"));
  });

  it("is sent with the Kwacha amounts as typed, converted by no one but the server", async () => {
    const page = await kwachaJournal(() => ({ rate: "27" }));
    expect(await screen.findByText("Balanced")).toBeInTheDocument();
    expect(total("Total Debit")).toBe("K100.00");
    expect(screen.getByRole("textbox", { name: "Amount, line 1" })).toHaveValue("100");
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/journal")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers/journal")[0]).toMatchObject({
      currency: "ZMW",
      exchangeRate: "27",
      entries: [
        { type: "CR", amount: "100" },
        { type: "DR", amount: "100" },
      ],
    });
  });

  it("is not sent while the date has no approved rate", async () => {
    const page = await kwachaJournal(() => respond(404, { message: "none" }));
    expect(await screen.findByText("No approved rate for this date; posting will be rejected")).toBeInTheDocument();
    expect(await screen.findByText("Balanced")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-save-journal-voucher"));
    expect(await screen.findByText("Approved historical USD/ZMW rate required")).toBeInTheDocument();
    expect(page.sent("POST", "/api/vouchers/journal")).toEqual([]);
  });
});
