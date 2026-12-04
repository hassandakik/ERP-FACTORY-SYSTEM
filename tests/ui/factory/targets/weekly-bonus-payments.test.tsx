/**
 * Weekly Flat Bonus Payments: approved, unpaid worker/weeks can be selected and
 * paid from a USD cash or bank account in one confirmed request; paid ones can
 * be reversed with a reason; the ledger check and the Excel audit read the same
 * rows. Read-only users see the list but cannot pay or reverse.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductionTargetWeeklyBonusPaymentsPanel } from "@/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { pinClock } from "./productionTargetsPage";
import { ACCOUNTS, WEEKLY_PAYMENTS, accounts, weeklyRows } from "./weeklyBonusFixtures";

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

function mount(options: Partial<RenderPageOptions> = {}): RenderedPage {
  const { api, ...rest } = options;
  return renderPage(<ProductionTargetWeeklyBonusPaymentsPanel initialDate="2026-11-18" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(WEEKLY_PAYMENTS, { start: "2026-11-16", end: "2026-11-16", currency: "USD", payments: weeklyRows });
      fake.get(ACCOUNTS, accounts);
      api?.(fake);
    },
  });
}

const rowOf = (name: string) => screen.getByText(name, { selector: "p.font-medium" }).closest("tr") as HTMLElement;
const cells = (name: string) =>
  within(rowOf(name))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

async function pickAccount(page: RenderedPage, label: string, name: string) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name }));
}

describe("Weekly flat bonus payments", () => {
  it("lists each reviewed worker/week with its amount, review and payment state", async () => {
    const page = mount();
    await screen.findByText("Ali", { selector: "p.font-medium" });
    expect(page.sent("GET", WEEKLY_PAYMENTS)).toHaveLength(1);
    expect(page.api.callsTo("GET", WEEKLY_PAYMENTS)[0].query.toString()).toBe("start=2026-11-16&end=2026-11-16");
    expect(cells("Ali").slice(1)).toEqual([
      "Ali2026-11-16 – 2026-11-21Pressing 72",
      "60 / 72",
      "$25.00",
      "Approved · unpaid",
      "Not posted",
      " Pay",
    ]);
    expect(cells("Cid").slice(1, 6)).toEqual([
      "Cid2026-11-16 – 2026-11-21Pressing 72",
      "60 / 72",
      "$30.00",
      "Paid",
      "2026-11-17 · Cash USDVoucher #9001",
    ]);
    expect(cells("Dan")[4]).toBe("Rejected");
    expect(cells("Eve")[4]).toBe("Reversed · locked");
    expect(within(rowOf("Dan")).getByRole("checkbox")).toBeDisabled();
    // Only USD (or currency-less) accounts can pay.
    await page.user.click(screen.getByRole("combobox", { name: "Weekly bonus paying account" }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Cash USD",
      "Bank Main",
    ]);
    await page.user.keyboard("{Escape}");
  });

  it("pays the selected approved weeks in one confirmed request", async () => {
    const page = mount({ api: (api) => api.post(`${WEEKLY_PAYMENTS}/post`, { posted: 2, replayed: 0 }) });
    await screen.findByText("Ali", { selector: "p.font-medium" });
    await page.user.click(screen.getByRole("button", { name: "Select all approved / unpaid" }));
    expect(screen.getByText("2 selected · $42.50")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review and Post" })).toBeDisabled();
    await pickAccount(page, "Weekly bonus paying account", "Cash USD");
    await page.user.click(screen.getByRole("button", { name: "Review and Post" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Confirm weekly flat bonus payment" });
    expect(
      within(dialog).getByText(/Pay 2 approved worker\/week bonuses totaling \$42.50 from Cash USD on 2026-11-18/)
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Approved fixed weekly bonus: $17.50")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Approve Payment & Pay" }));

    await waitFor(() => expect(page.sent("POST", `${WEEKLY_PAYMENTS}/post`)).toHaveLength(1));
    expect(page.sent("POST", `${WEEKLY_PAYMENTS}/post`)[0]).toEqual({
      confirm: true,
      currency: "USD",
      paymentDate: "2026-11-18",
      cashAccountId: 9,
      selections: [
        { weekStart: "2026-11-16", workerId: 1, expectedAmount: "25.00" },
        { weekStart: "2026-11-16", workerId: 2, expectedAmount: "17.50" },
      ],
    });
    expect(await screen.findByText("2 new vouchers; 0 exact retries. Check Daybook.")).toBeInTheDocument();
    expect(screen.getByText("0 selected · $0.00")).toBeInTheDocument();
  });

  it("pays one row from its own Pay button and reports a refused payment", async () => {
    const page = mount({
      api: (api) => api.post(`${WEEKLY_PAYMENTS}/post`, respond(409, { message: "Amount changed since approval" })),
    });
    await screen.findByText("Ali", { selector: "p.font-medium" });
    await page.user.click(screen.getByTestId("pay-weekly-production-bonus-12"));
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText(/Pay 1 approved worker\/week bonuses totaling \$17.50 from selected account/)
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Approve Payment & Pay" })).toBeDisabled();
    await pickAccount(page, "Confirm weekly bonus paying account", "Bank Main");
    await page.user.click(within(dialog).getByRole("button", { name: "Approve Payment & Pay" }));
    expect(await screen.findByText("Amount changed since approval")).toBeInTheDocument();
    expect(page.sent("POST", `${WEEKLY_PAYMENTS}/post`)[0]).toMatchObject({
      cashAccountId: 11,
      selections: [{ weekStart: "2026-11-16", workerId: 2, expectedAmount: "17.50" }],
    });
  });

  it("reverses a paid week only with a reason", async () => {
    const page = mount({ api: (api) => api.post(`${WEEKLY_PAYMENTS}/501/reverse`, { reversed: true }) });
    await screen.findByText("Ali", { selector: "p.font-medium" });
    await page.user.click(within(rowOf("Cid")).getByRole("button", { name: "Reverse" }));
    const dialog = await screen.findByRole("dialog", { name: "Reverse weekly bonus payment" });
    expect(within(dialog).getByText("Cid · 2026-11-16 · $30.00")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirm Reversal" })).toBeDisabled();
    await page.user.type(within(dialog).getByPlaceholderText("Explain the correction"), "  Paid twice  ");
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm Reversal" }));
    await waitFor(() =>
      expect(page.sent("POST", `${WEEKLY_PAYMENTS}/501/reverse`)).toEqual([
        { confirm: true, reversalDate: "2026-11-18", reason: "Paid twice" },
      ])
    );
    expect(await screen.findByText("Weekly bonus payment reversed")).toBeInTheDocument();
  });

  it("only accepts Monday weeks", async () => {
    const page = mount();
    await screen.findByText("Ali", { selector: "p.font-medium" });
    fireEvent.change(screen.getByLabelText("Weekly bonus to Monday"), { target: { value: "2026-11-24" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose Monday start/end weeks, up to one year apart.");
    expect(screen.getByRole("button", { name: "Verify accounting" })).toBeDisabled();
    expect(page.api.callsTo("GET", WEEKLY_PAYMENTS).map((call) => call.query.get("end"))).toEqual(["2026-11-16"]);
    fireEvent.change(screen.getByLabelText("Weekly bonus to Monday"), { target: { value: "2026-11-30" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", WEEKLY_PAYMENTS).map((call) => call.query.get("end"))).toContain("2026-11-30")
    );
  });

  it("keeps a read-only user from paying or reversing", async () => {
    const page = mount({ role: "View Only" });
    await screen.findByText("Ali", { selector: "p.font-medium" });
    expect(screen.queryByRole("button", { name: "Review and Post" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pay$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reverse" })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("shows the empty list and a load error", async () => {
    mount({
      api: (api) =>
        api
          .get(WEEKLY_PAYMENTS, { start: "2026-11-16", end: "2026-11-16", currency: "USD", payments: [] })
          .get(ACCOUNTS, respond(403, { message: "No cash accounts for you" })),
    });
    expect(await screen.findByText("No reviewed weekly bonuses in this date range.")).toBeInTheDocument();
    expect(await screen.findByText("No cash accounts for you")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select all approved / unpaid" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Export Excel/ })).toBeDisabled();
  });

  it("shows the server's message when the weeks fail to load", async () => {
    mount({ api: (api) => api.get(WEEKLY_PAYMENTS, respond(500, { message: "Weekly ledger offline" })) });
    expect(await screen.findByText("Weekly ledger offline")).toBeInTheDocument();
  });
});
