/**
 * Production Bonuses checkout, rendered: it opens in manual mode where every
 * roster worker can be ticked and given a separate USD amount (calculated
 * rewards are untouched), linked workers are grouped but stay individually
 * selectable, an achieved day is marked, a weekly-flat worker shows its
 * projected amount without becoming a payable daily bonus, and the manual
 * payout posts exactly the ticked workers and amounts for the roster date.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ calls: [] as Array<{ method: string; path: string; body?: unknown }> }));
const DAY = "2026-01-07";
const offers = [
  {
    date: "2026-01-05",
    workerId: 1,
    workerName: "Ali",
    linkGroupId: 5,
    target: 5,
    produced: 8,
    extra: 3,
    status: "pending",
    amount: "3.00",
  },
  {
    date: "2026-01-06",
    workerId: 1,
    workerName: "Ali",
    linkGroupId: 5,
    target: 5,
    produced: 4,
    extra: 0,
    status: "no_bonus",
    amount: "0.00",
  },
  {
    date: "2026-01-05",
    workerId: 2,
    workerName: "Bea",
    linkGroupId: 5,
    target: 5,
    produced: 2,
    extra: 0,
    status: "no_bonus",
    amount: "0.00",
  },
  {
    date: "2026-01-05",
    workerId: 3,
    workerName: "Cara",
    linkGroupId: null,
    target: 5,
    produced: 9,
    extra: 4,
    status: "weekly",
    amount: "0.00",
    weeklyBonus: { weekStart: "2026-01-05", amount: "25.00", state: "projected" },
  },
].map((offer) => ({
  category: "Pressing",
  method: "standard",
  lines: [],
  token: "t".repeat(64),
  issue: null,
  ...offer,
}));

function respond(path: string) {
  if (path.startsWith("/api/factory/production-target-bonuses/checkout?")) return { offers };
  if (path.includes("/payment-accounts"))
    return { accounts: [{ id: 9, name: "Cash USD", code: "C1", openingCurrency: "USD" }] };
  if (path.includes("/checkout/manual-payments")) return { payments: [] };
  if (path.startsWith("/api/factory/staff-tracking/production-bonuses?")) return { canDecide: true, rows: [] };
  if (path.includes("/manual-pay")) return { posted: 1, replayed: 0 };
  return {};
}

vi.mock("@/lib/factoryApi", () => ({
  factoryApiRequest: vi.fn(async (method: string, path: string, body?: unknown) => {
    api.calls.push({ method, path, body });
    return { ok: true, status: 200, json: async () => respond(path) };
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ allowed: true, reason: null }),
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/components/accounts/UnifiedAccountPicker", () => ({
  UnifiedAccountPicker: (props: {
    options: Array<{ value: string; name: string }>;
    value: string;
    onChange: (value: string) => void;
    ariaLabel?: string;
  }) => (
    <select aria-label={props.ariaLabel} value={props.value} onChange={(event) => props.onChange(event.target.value)}>
      <option value="">Select</option>
      {props.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.name}
        </option>
      ))}
    </select>
  ),
}));

// Panels inside the hidden weekly and settings sections have their own tests.
vi.mock("@/pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel", () => ({
  ProductionBonusWeeklyMethodPanel: () => null,
}));
vi.mock("@/pages/factory/productiontargets/ProductionBonusWeeklyPreviewPanel", () => ({
  ProductionBonusWeeklyPreviewPanel: () => null,
}));
vi.mock("@/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel", () => ({
  ProductionTargetWeeklyBonusPaymentsPanel: () => null,
}));
vi.mock("@/pages/factory/productiontargets/ProductionBonusCategoryRatesPanel", () => ({
  ProductionBonusCategoryRatesPanel: () => null,
}));

import { ProductionBonusCheckoutPanel } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanel";

function mount() {
  api.calls.length = 0;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductionBonusCheckoutPanel initialDate={DAY} />
    </QueryClientProvider>
  );
}

const desktopSheet = () => screen.getByTestId("production-daily-sheet-scroll-area");

afterEach(() => cleanup());

describe("Production Bonuses checkout", () => {
  it("opens in manual mode with every roster worker selectable and linked workers grouped", async () => {
    mount();
    expect(await screen.findByText("3 available for manual payment")).toBeInTheDocument();
    const sheet = desktopSheet();
    for (const name of ["Ali", "Bea", "Cara"]) {
      expect(within(sheet).getByRole("checkbox", { name: `Select bonus ${name}` })).toBeEnabled();
    }
    expect(within(sheet).getByText("Linked to Ali")).toBeInTheDocument();
    expect(within(sheet).getByTestId("linked-period-total-1")).toBeInTheDocument();
    // Ali's 8/5 and Cara's 9/5 days are marked as achieved; Ali's 4/5 and Bea's 2/5 are not.
    expect(within(sheet).getAllByLabelText("Target met")).toHaveLength(2);
    expect(within(sheet).getByLabelText("80% of daily target")).toBeInTheDocument();
    expect(within(sheet).getByText("Projected · finish week and approve before payment")).toBeInTheDocument();
    expect(screen.getByText(/1 weekly bonuses projected/)).toBeInTheDocument();
  });

  it("offers only payable calculated bonuses outside manual mode", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("3 available for manual payment");
    await user.click(screen.getByRole("button", { name: "Calculated daily bonus" }));
    expect(screen.getByText("1 Ready to pay")).toBeInTheDocument();
    const sheet = desktopSheet();
    expect(within(sheet).getByRole("checkbox", { name: "Select bonus Ali" })).toBeEnabled();
    // Bea has no extra bales; Cara's week is paid through the weekly flat bonus.
    expect(within(sheet).getByRole("checkbox", { name: "Select bonus Bea" })).toBeDisabled();
    expect(within(sheet).getByRole("checkbox", { name: "Select bonus Cara" })).toBeDisabled();
  });

  it("posts the ticked workers with their entered amounts for the roster date", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("3 available for manual payment");
    const sheet = desktopSheet();
    await user.click(within(sheet).getByRole("checkbox", { name: "Select bonus Bea" }));
    await user.type(within(sheet).getByLabelText("Manual bonus USD for Bea"), "7.5");
    await user.selectOptions(screen.getByLabelText("Manual bonus paying account"), "9");
    await user.clear(screen.getByLabelText("Manual bonus payment date"));
    await user.type(screen.getByLabelText("Manual bonus payment date"), "2026-01-10");
    await user.click(screen.getByRole("button", { name: /Review and pay \$7\.50/ }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: /pay/i }));

    await waitFor(() => expect(api.calls.some((call) => call.path.endsWith("/checkout/manual-pay"))).toBe(true));
    const post = defined(
      api.calls.find((call) => call.path.endsWith("/checkout/manual-pay")),
      "...ath.endsWith('/checkout/manual-pay'))"
    );
    expect(post.method).toBe("POST");
    expect(post.body).toMatchObject({
      confirm: true,
      currency: "USD",
      weekStart: "2026-01-05",
      rosterDate: DAY,
      paymentDate: "2026-01-10",
      cashAccountId: 9,
      selections: [{ workerId: 2, amount: "7.5" }],
    });
    // Calculated rewards were not touched: no daily pay or approval request.
    expect(api.calls.some((call) => call.method === "POST" && call.path.endsWith("/checkout/pay"))).toBe(false);
  });
});
