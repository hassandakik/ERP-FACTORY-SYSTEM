/**
 * The phone card for each worker's bonus: the payment status it states, and
 * that it can be selected only when there is something ready to pay.
 */
import { screen, within } from "@testing-library/react";
import {
  ProductionBonusWeeklySheet,
  type BonusSheetWorker,
} from "@/pages/factory/productiontargets/ProductionBonusWeeklySheet";
import { renderWithProviders } from "./helpers";

const worker: BonusSheetWorker = {
  workerId: 18,
  workerName: "Factory Operator",
  days: [
    {
      date: "2026-11-05",
      target: 25,
      produced: 28,
      extra: 3,
      category: "Cotton",
      issue: null,
      status: "ready",
      linkGroupId: null,
    },
  ],
  target: 25,
  produced: 28,
  extra: 3,
  amount: 12,
  weeklyAmount: 0,
  weeklyProjected: false,
  weeklyApproved: false,
  readyDays: 1,
  paidDays: 0,
  needsSetup: 0,
  blockedDays: 0,
  weeklyDays: 0,
};

describe("Bonus worker card status", () => {
  it.each([
    ["Paid", { readyDays: 0, paidDays: 1 }, false],
    ["Ready to pay", {}, true],
    ["Bonus projected", { readyDays: 0, weeklyProjected: true, weeklyAmount: 5 }, false],
    ["Bonus approved", { readyDays: 0, weeklyApproved: true, weeklyAmount: 5 }, false],
    ["Needs setup", { readyDays: 0, needsSetup: 1 }, false],
    ["Weekly target not exceeded", { readyDays: 0, extra: 0 }, false],
  ] as const)("says %s on the worker card, selectable only when payable", (status, extra, payable) => {
    renderWithProviders(
      <ProductionBonusWeeklySheet
        from="2026-11-05"
        to="2026-11-05"
        workers={[{ ...worker, ...extra }]}
        selected={[]}
        onToggle={vi.fn()}
        loading={false}
      />
    );
    const card = within(screen.getByTestId("bonus-mobile-worker-18"));
    expect(card.getByText(status)).toBeInTheDocument();
    expect(card.getByRole<HTMLInputElement>("checkbox").disabled).toBe(!payable);
  });
});
