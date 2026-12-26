// The Factory customers list names the reason it is empty, and shows a customer
// that has no balance or phone yet without inventing either.
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { FactoryCustomersSection } from "@/pages/factory/factorycustomers/FactoryCustomersSection";

type Props = ComponentProps<typeof FactoryCustomersSection>;

function renderList(overrides: Partial<Props>) {
  const props = {
    formatCashAmount: (amount: number) => `$${amount.toFixed(2)}`,
    navigate: vi.fn(),
    openEdit: vi.fn(),
    pagedCustomers: [],
    prefs: { density: "standard" },
    recordChanges: { allowed: true },
    search: "",
    setDeletingCustomer: vi.fn(),
    showActionsColumn: true,
    showBalanceColumn: true,
    zeroBalanceCount: 0,
    ...overrides,
  } as Partial<Props> as Props;
  return render(<FactoryCustomersSection {...props} />);
}

describe("Factory customers list", () => {
  it.each([
    [{ noRuleMatches: true, search: "abc" }, "No customers match the column filters"],
    [{ search: "abc", zeroBalanceCount: 2 }, "No customers match your search"],
    [{ zeroBalanceCount: 2 }, "All customers currently have a zero balance"],
    [{}, "No customers yet"],
  ])("explains an empty list (%j)", (state, message) => {
    renderList(state);
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
  });

  it("shows a dash for a customer without a balance", () => {
    renderList({
      pagedCustomers: [{ id: 7, legalName: "Blue Harbour Trading" }] as Props["pagedCustomers"],
    });
    expect(screen.getAllByText("Blue Harbour Trading").length).toBeGreaterThan(0);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("text-customer-balance-7")).toBeNull();
  });
});
