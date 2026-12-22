/** Weekly bonus sheet on a phone: each worker's payment state and who can be picked. */
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ProductionBonusWeeklySheet,
  type BonusSheetWorker,
} from "@/pages/factory/productiontargets/ProductionBonusWeeklySheet";
import { renderPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const worker = (workerId: number, extra: Partial<BonusSheetWorker> = {}): BonusSheetWorker => ({
  workerId,
  workerName: `Worker ${workerId}`,
  days: [
    {
      date: "2026-11-05",
      target: 10,
      produced: 8,
      extra: 0,
      category: "Cotton",
      issue: null,
      status: "ready",
      linkGroupId: null,
    },
  ],
  target: 10,
  produced: 8,
  extra: 0,
  amount: 0,
  weeklyAmount: 0,
  weeklyProjected: false,
  weeklyApproved: false,
  readyDays: 0,
  paidDays: 0,
  needsSetup: 0,
  blockedDays: 0,
  weeklyDays: 0,
  ...extra,
});

function open(props: Partial<React.ComponentProps<typeof ProductionBonusWeeklySheet>>) {
  const onToggle = vi.fn();
  renderPage(
    <ProductionBonusWeeklySheet
      from="2026-11-05"
      to="2026-11-05"
      workers={[]}
      selected={[]}
      onToggle={onToggle}
      loading={false}
      {...props}
    />,
    { appMode: "factory", axe: FACTORY_AXE }
  );
  return onToggle;
}
const card = (id: number) => within(screen.getByTestId(`bonus-mobile-worker-${id}`));
const state = (id: number) => card(id).getByRole("button").nextElementSibling?.textContent;

describe("Weekly bonus — phone cards", () => {
  it("gives every payment state its own wording and only lets ready workers be picked", () => {
    const onToggle = open({
      workers: [
        worker(1, { readyDays: 1 }),
        worker(2, { paidDays: 1 }),
        worker(3, { weeklyProjected: true, weeklyAmount: 5 }),
        worker(4, { weeklyApproved: true, weeklyAmount: 5 }),
        worker(5, { needsSetup: 1 }),
        worker(6),
      ],
      selected: [],
    });
    const states = [1, 2, 3, 4, 5, 6].map(state);
    expect(new Set(states).size).toBe(6);
    expect(states.every(Boolean)).toBe(true);
    expect([1, 2, 3, 4, 5, 6].map((id) => card(id).getByRole("checkbox").hasAttribute("disabled"))).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
    ]);
    fireEvent.click(card(1).getByRole("button"));
    expect(onToggle).toHaveBeenCalledWith(1, true);
  });

  it("locks a worker already paid by hand and hides their amount", () => {
    open({ workers: [worker(1), worker(2)], selected: [1, 2], manualMode: true, manuallyPaidIds: [2] });
    expect(card(1).getByRole("checkbox")).toBeEnabled();
    expect(screen.getByTestId("bonus-mobile-amount-1")).toBeInTheDocument();
    expect(card(2).getByRole("checkbox")).toBeDisabled();
    expect(screen.queryByTestId("bonus-mobile-amount-2")).not.toBeInTheDocument();
    expect(state(1)).not.toBe(state(2));
  });

  it("totals a linked pair once and shows their shared daily target", () => {
    const linked = (id: number, produced: number) => {
      const base = worker(id, { readyDays: 1, produced });
      return { ...base, days: [{ ...base.days[0], produced, linkGroupId: 7 }] };
    };
    open({ workers: [linked(1, 12), linked(2, 6)] });
    const total = screen.getByTestId("linked-mobile-period-total-1");
    expect(total).toHaveTextContent("Target: 20");
    expect(within(total).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "90");
    expect(screen.queryByTestId("linked-mobile-period-total-2")).not.toBeInTheDocument();
    expect(card(2).getByText("Shared daily target · 2 workers")).toBeInTheDocument();
  });

  it("says when it is loading or has nobody to show", () => {
    open({ loading: true });
    const list = screen.getByTestId("production-bonus-mobile-workers");
    expect(within(list).queryByTestId("bonus-mobile-summary")).not.toBeInTheDocument();
    expect(list.textContent).toBeTruthy();
  });
});
