/**
 * Bonus money for roles that may only look: the payment, rate and reversal
 * actions are refused on this device before anything reaches the server, even
 * if a control that starts them is still on screen.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProductionBonusCheckoutPanelState } from "@/pages/factory/productiontargets/useProductionBonusCheckoutPanelState";
import { useProductionTargetWeeklyBonusPaymentsPanelState } from "@/pages/factory/productiontargets/useProductionTargetWeeklyBonusPaymentsPanelState";
import { renderPage, respond, type HarnessRole, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { pinClock } from "./productionTargetsPage";
import { ACCOUNTS, WEEKLY_PAYMENTS, accounts, weeklyRows } from "./weeklyBonusFixtures";

const DENIED = "Your role can view existing records but cannot change, delete, approve or reverse them.";
const CHECKOUT = "/api/factory/production-target-bonuses/checkout";
const BONUSES = "/api/factory/staff-tracking/production-bonuses";

function Checkout() {
  const state = useProductionBonusCheckoutPanelState({ initialDate: "2026-11-18" });
  return (
    <>
      <button onClick={() => state.pay.mutate({ accountId: "1", paymentDate: "2026-11-18" })}>Pay</button>
      <button onClick={() => state.saveRate.mutate("2")}>Save rate</button>
      <button onClick={() => state.reverseMutation.mutate("Wrong worker")}>Reverse</button>
    </>
  );
}

function Weekly({ initialDate = "2026-11-18" }: { initialDate?: string }) {
  const state = useProductionTargetWeeklyBonusPaymentsPanelState({ initialDate });
  return (
    <>
      <p>{state.error instanceof Error ? state.error.message : `${state.rows.length} weeks, valid ${state.valid}`}</p>
      <button onClick={() => state.payment.mutate()}>Pay</button>
      <button onClick={() => state.reversal.mutate("2026-11-18")}>Reverse</button>
    </>
  );
}

const mount = (ui: React.ReactElement, role: HarnessRole, api?: RenderPageOptions["api"]) =>
  renderPage(ui, {
    appMode: "factory",
    axe: FACTORY_AXE,
    role,
    api: (fake) => {
      fake.get(BONUSES, { canDecide: false, rows: [] });
      fake.get(ACCOUNTS, accounts);
      fake.get(WEEKLY_PAYMENTS, { start: "2026-11-16", end: "2026-11-16", currency: "USD", payments: weeklyRows });
      api?.(fake);
    },
  });

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

describe.each<HarnessRole>(["View Only", "Create Only"])("bonus money for %s", (role) => {
  it.each(["Pay", "Save rate", "Reverse"])("refuses the daily bonus action %s", async (action) => {
    const page = mount(<Checkout />, role);
    await page.user.click(screen.getByRole("button", { name: action }));
    expect(await screen.findByText(DENIED)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    expect(page.api.callsTo("GET", CHECKOUT)).toHaveLength(0);
  });

  it.each(["Pay", "Reverse"])("refuses the weekly bonus action %s", async (action) => {
    const page = mount(<Weekly />, role);
    expect(await screen.findByText("5 weeks, valid true")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: action }));
    expect(await screen.findByText(DENIED)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("Weekly bonus payments that cannot be read", () => {
  it("gives the reason, or a plain message when the reply is not readable", async () => {
    const first = mount(<Weekly />, "Admin", (api) =>
      api.get(WEEKLY_PAYMENTS, respond(500, { message: "Cannot load weekly payments" }))
    );
    expect(await screen.findByText("Cannot load weekly payments")).toBeInTheDocument();
    first.unmount();
    mount(<Weekly />, "Admin", (api) =>
      api.get(WEEKLY_PAYMENTS, () => new Response("<html>", { status: 502, headers: { "Content-Type": "text/html" } }))
    );
    await waitFor(() => expect(screen.getByRole("paragraph")).not.toHaveTextContent("weeks, valid"));
    expect(screen.getByRole("paragraph")).not.toHaveTextContent("<html>");
  });

  it("asks for nothing while there is no usable date", async () => {
    const page = mount(<Weekly initialDate="" />, "Admin");
    expect(await screen.findByText("0 weeks, valid false")).toBeInTheDocument();
    expect(page.api.callsTo("GET", WEEKLY_PAYMENTS)).toHaveLength(0);
  });
});
