/**
 * Production Bonuses checkout, "Calculated daily bonus": the payable workers
 * are ticked, the locked total is reviewed and posted once with each day's
 * token; an unpaid rate can be edited and a posted payment reversed. Manual
 * payouts refuse bad amounts and can be reversed from the history.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductionBonusCheckoutPanel } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanel";
import type {
  Offer,
  PaymentRow,
} from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { pickAccount } from "../pickers";
import { pinClock } from "./productionTargetsPage";
import { ACCOUNTS, accounts } from "./weeklyBonusFixtures";

const CHECKOUT = "/api/factory/production-target-bonuses/checkout";
const MANUAL = `${CHECKOUT}/manual-payments`;
const BONUSES = "/api/factory/staff-tracking/production-bonuses";
const token = (letter: string) => letter.repeat(64);

function offer(workerId: number, workerName: string, extra: Partial<Offer> = {}): Offer {
  return {
    date: "2026-11-16",
    workerId,
    workerName,
    linkGroupId: null,
    category: "Pressing",
    target: 5,
    produced: 8,
    extra: 3,
    method: "standard",
    lines: [],
    amount: "3.00",
    token: token("a"),
    status: "pending",
    issue: null,
    ...extra,
  };
}

const offers: Offer[] = [
  offer(1, "Ali", {
    lines: [{ category: "Pressing", produced: 8, extra: 3, rate: "1.0000", bonus: "3.00" }],
  }),
  offer(1, "Ali", { date: "2026-11-17", amount: "4.50", status: "approved", token: token("b") }),
  offer(2, "Bea", { status: "paid", amount: "2.00" }),
  offer(3, "Cid", { status: "needs_setup", issue: "No rate is set", amount: "0.00" }),
  // A Sunday is a holiday: it never becomes payable, whatever the server says.
  offer(4, "Dan", { date: "2026-11-15", amount: "9.00" }),
];
const beaPayment: PaymentRow = {
  reviewId: 21,
  workerId: 2,
  date: "2026-11-16",
  paymentId: 77,
  paymentStatus: "POSTED",
  cashAccountName: "Cash USD",
  voucherId: 900,
};

const PREVIEW = { from: "2026-11-16", to: "2026-11-18", method: "standard", currency: "USD" };

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

function mount(options: Partial<RenderPageOptions> = {}): RenderedPage {
  const { api, ...rest } = options;
  return renderPage(<ProductionBonusCheckoutPanel initialDate="2026-11-18" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(BONUSES, { canDecide: true, rows: [] });
      fake.get(CHECKOUT, { ...PREVIEW, offers });
      fake.get(ACCOUNTS, accounts);
      fake.get(`${BONUSES}/payments`, { payments: [beaPayment] });
      fake.get(MANUAL, { payments: [] });
      fake.get("/api/factory/production-target-bonuses/category-rates", { categories: [], history: [] });
      fake.get("/api/factory/production-target-bonuses/weekly-method", {
        effective: { method: "per_extra_bale", effectiveWeek: "2026-11-16", flatBonusUsd: null },
        history: [],
        historyTruncated: false,
      });
      api?.(fake);
    },
  });
}

const sheet = () => within(screen.getByTestId("production-daily-sheet-scroll-area"));

async function calculated(page: RenderedPage, workers = 3) {
  await screen.findByText(`${workers} available for manual payment`);
  await page.user.click(screen.getByRole("button", { name: "Calculated daily bonus" }));
}

async function reviewAli(page: RenderedPage) {
  await calculated(page);
  await page.user.click(sheet().getByRole("checkbox", { name: "Select bonus Ali" }));
  await page.user.click(screen.getByRole("button", { name: "Review & Pay" }));
  return screen.findByRole("dialog", { name: "Verify and pay production bonuses" });
}

describe("Calculated production bonuses", () => {
  it("keeps a linked teammate in view when searching for one of the pair", async () => {
    const team = [offer(1, "Ali", { linkGroupId: 7 }), offer(2, "Bea", { linkGroupId: 7 }), offer(3, "Cid")];
    const page = mount({ api: (fake) => fake.get(CHECKOUT, { ...PREVIEW, offers: team }) });
    await calculated(page);
    await page.user.type(screen.getByPlaceholderText("Search workers..."), "bea");
    await waitFor(() => expect(sheet().queryByRole("checkbox", { name: "Select bonus Cid" })).not.toBeInTheDocument());
    expect(sheet().getByRole("checkbox", { name: "Select bonus Ali" })).toBeInTheDocument();
    expect(sheet().getByRole("checkbox", { name: "Select bonus Bea" })).toBeInTheDocument();
  });

  it("reviews and posts every ready day of the ticked worker with its token", async () => {
    const page = mount({ api: (fake) => fake.post(`${CHECKOUT}/pay`, { posted: 2, replayed: 0 }) });
    const dialog = await reviewAli(page);
    expect(within(dialog).getAllByText("Ali")).toHaveLength(2);
    expect(within(dialog).getByRole("button", { name: "Approve & Pay $7.50" })).toBeDisabled();
    await pickAccount(page, within(dialog), "Pay from Cash / Bank (USD)", accounts.accounts[0].name);
    fireEvent.change(within(dialog).getByLabelText("Payment date"), { target: { value: "2026-11-19" } });
    await page.user.click(within(dialog).getByRole("button", { name: "Approve & Pay $7.50" }));

    expect(await screen.findByText("Production bonuses paid")).toBeInTheDocument();
    expect(screen.getByText("2 payments posted; 0 safe retries. See Daybook.")).toBeInTheDocument();
    expect(page.sent("POST", `${CHECKOUT}/pay`)).toEqual([
      {
        method: "standard",
        rosterDate: "2026-11-18",
        confirm: true,
        currency: "USD",
        paymentDate: "2026-11-19",
        cashAccountId: accounts.accounts[0].id,
        selections: [
          { date: "2026-11-16", workerId: 1, expectedAmount: "3.00", token: token("a") },
          { date: "2026-11-17", workerId: 1, expectedAmount: "4.50", token: token("b") },
        ],
      },
    ]);
    await waitFor(() => expect(sheet().getByRole("checkbox", { name: "Select bonus Ali" })).not.toBeChecked());
  });

  it("keeps the selection when the payment is refused, and can be cancelled", async () => {
    const page = mount({
      api: (fake) => fake.post(`${CHECKOUT}/pay`, () => respond(409, { message: "The amount changed" })),
    });
    const dialog = await reviewAli(page);
    await pickAccount(page, within(dialog), "Pay from Cash / Bank (USD)", accounts.accounts[0].name);
    await page.user.click(within(dialog).getByRole("button", { name: /Approve & Pay/ }));
    expect(await screen.findByText("The amount changed")).toBeInTheDocument();
    expect(sheet().getByRole("checkbox", { name: "Select bonus Ali" })).toBeChecked();

    await page.user.click(screen.getByRole("button", { name: "Review & Pay" }));
    const again = await screen.findByRole("dialog");
    await page.user.click(within(again).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.sent("POST", `${CHECKOUT}/pay`)).toHaveLength(1);
  });

  it("selects and clears every payable worker, and filters by status and name", async () => {
    const page = mount();
    await calculated(page);
    await page.user.click(screen.getByRole("button", { name: "Select all payable" }));
    expect(screen.getByText("1 Selected workers")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByText("0 Selected workers")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Ready" }));
    expect(sheet().queryByRole("checkbox", { name: "Select bonus Bea" })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "All Production Targets workers" }));
    expect(sheet().getByRole("checkbox", { name: "Select bonus Bea" })).toBeDisabled();
    await page.user.type(screen.getByRole("textbox", { name: "Search workers..." }), "cid");
    expect(sheet().queryByRole("checkbox", { name: "Select bonus Ali" })).not.toBeInTheDocument();
    expect(sheet().getByRole("checkbox", { name: "Select bonus Cid" })).toBeDisabled();
    expect(sheet().queryByText("Dan")).not.toBeInTheDocument();
  });

  it("reads the chosen dates and method, clears the selection and refuses a bad range", async () => {
    const page = mount();
    await calculated(page);
    await page.user.click(sheet().getByRole("checkbox", { name: "Select bonus Ali" }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-17" } });
    expect(await screen.findByText("0 Selected workers")).toBeInTheDocument();
    await waitFor(() =>
      expect(page.api.callsTo("GET", CHECKOUT).at(-1)?.query.toString()).toBe(
        "from=2026-11-17&to=2026-11-18&method=standard"
      )
    );
    await page.user.click(screen.getByRole("combobox", { name: "Bonus calculation" }));
    await page.user.click(await screen.findByRole("option", { name: "Category rate · per extra bale" }));
    await waitFor(() => expect(page.api.callsTo("GET", CHECKOUT).at(-1)?.query.get("method")).toBe("category"));
    // Category rates are edited elsewhere.
    expect(screen.queryByRole("button", { name: "Edit rate" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    expect(await screen.findByText("Choose a valid From/To range of up to 32 days.")).toBeInTheDocument();
  });

  it("changes an unpaid worker's rate from today", async () => {
    const page = mount({ api: (fake) => fake.post(`${BONUSES}/rate`, { id: 5 }) });
    await calculated(page);
    await page.user.click(sheet().getAllByRole("button", { name: "Edit rate" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Set per-extra-bale rate" });
    const rate = within(dialog).getByLabelText(/USD per extra bale/);
    expect(rate).toHaveValue("1.0000");
    await page.user.clear(rate);
    await page.user.type(rate, "1.25");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Save rate" })).toBeEnabled());
    await page.user.click(within(dialog).getByRole("button", { name: "Save rate" }));
    expect(await screen.findByText("Standard per-bale rate saved")).toBeInTheDocument();
    expect(page.sent("POST", `${BONUSES}/rate`)).toEqual([
      { workerId: 1, effectiveFrom: "2026-11-18", ratePerBale: "1.25" },
    ]);
  });

  it("reverses a posted payment, and reports a refused reversal", async () => {
    let refuse = true;
    const page = mount({
      api: (fake) =>
        fake.post(`${BONUSES}/payments/77/reverse`, () =>
          refuse ? respond(409, { message: "The period is closed" }) : { ok: true }
        ),
    });
    await calculated(page);
    await page.user.click(await sheet().findByRole("button", { name: "Reverse" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Reverse bonus payment" });
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm reversal" }));
    expect(await screen.findAllByText("The period is closed")).not.toHaveLength(0);
    refuse = false;
    await page.user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirm reversal" }));
    expect(await screen.findByText("Payment reversed in Daybook")).toBeInTheDocument();
    expect(page.sent("POST", `${BONUSES}/payments/77/reverse`).at(-1)).toEqual({
      confirm: true,
      reversalDate: "2026-11-18",
      reason: "Production bonus payment reversal confirmed by the operator",
    });
  });

  it("says why nothing can be paid, and shows a failed calculation", async () => {
    const page = mount({ api: (fake) => fake.get(CHECKOUT, { offers: [offers[2]] }) });
    await calculated(page, 1);
    expect(await screen.findByText("No payable daily bonuses in this date range.")).toBeInTheDocument();
    page.unmount();

    mount({ api: (fake) => fake.get(CHECKOUT, () => respond(500, { message: "Targets are unavailable" })) });
    expect(await screen.findByText("Targets are unavailable")).toBeInTheDocument();
  });
});

describe("Manual production bonuses", () => {
  const posted = {
    id: 31,
    workerId: 1,
    workerName: "Ali",
    amount: "12.00",
    paymentDate: "2026-11-17",
    voucherId: 812,
    status: "POSTED",
  };

  it("selects everyone, asks for valid amounts and can be cancelled", async () => {
    const page = mount();
    await screen.findByText("3 available for manual payment");
    await page.user.click(screen.getByRole("button", { name: "Select all payable" }));
    expect(screen.getByText(/Enter a positive USD amount/)).toBeInTheDocument();
    for (const name of ["Ali", "Bea", "Cid"]) {
      await page.user.type(sheet().getByLabelText(`Manual bonus USD for ${name}`), "2");
    }
    await pickAccount(page, screen, "Manual bonus paying account", accounts.accounts[0].name);
    await page.user.click(screen.getByRole("button", { name: "Review and pay $6.00" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Confirm manual bonus payment" });
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByText(/Enter a positive USD amount/)).not.toBeInTheDocument();
  });

  it("reports a refused payment and keeps the amounts", async () => {
    const page = mount({
      api: (fake) => fake.post(`${CHECKOUT}/manual-pay`, () => respond(409, { message: "The account is closed" })),
    });
    await screen.findByText("3 available for manual payment");
    await page.user.click(sheet().getByRole("checkbox", { name: "Select bonus Bea" }));
    await page.user.type(sheet().getByLabelText("Manual bonus USD for Bea"), "7.5");
    await pickAccount(page, screen, "Manual bonus paying account", accounts.accounts[0].name);
    await page.user.click(screen.getByRole("button", { name: "Review and pay $7.50" }));
    await page.user.click(await screen.findByRole("button", { name: "Post payment" }));
    // The question stays open with the reason, which the message also gives.
    expect((await screen.findAllByText("The account is closed")).length).toBeGreaterThan(0);
    expect(sheet().getByLabelText("Manual bonus USD for Bea")).toHaveValue("7.5");
  });

  it("does not offer an already paid worker again and reverses the payment", async () => {
    let refuse = true;
    const page = mount({
      api: (fake) => {
        fake.get(MANUAL, { payments: [posted] });
        fake.post(`${MANUAL}/31/reverse`, () =>
          refuse ? respond(409, { message: "Already reversed" }) : { ok: true }
        );
      },
    });
    expect(await screen.findByText("2 available for manual payment")).toBeInTheDocument();
    expect(sheet().getByRole("checkbox", { name: "Select bonus Ali" })).toBeDisabled();
    const history = within(screen.getByTestId("manual-production-bonus-history"));
    expect(history.getByText(/\$12\.00 · 2026-11-17 · Voucher #812/)).toBeInTheDocument();
    await page.user.click(history.getByText("Reverse"));
    await page.user.click(await screen.findByRole("button", { name: "Confirm reversal" }));
    expect((await screen.findAllByText("Already reversed")).length).toBeGreaterThan(0);
    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Confirm reversal" }));
    expect(await screen.findByText("Manual bonus reversed")).toBeInTheDocument();
  });

  it("shows failed accounts and history", async () => {
    mount({
      api: (fake) => {
        fake.get(ACCOUNTS, () => respond(500, { message: "Accounts are unavailable" }));
        fake.get(MANUAL, () => respond(500, { message: "History is unavailable" }));
      },
    });
    expect(await screen.findByText("Accounts are unavailable")).toBeInTheDocument();
    expect(await screen.findByText("History is unavailable")).toBeInTheDocument();
  });
});
