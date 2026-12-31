import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LubumbashiManagementOpening } from "@/pages/netprofitdetails/LubumbashiManagementOpening";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const props = {
  company: { id: 1, companyType: "erp", specialRules: { gc_lshi_position: true } },
  period: { fromDate: "2026-12-09", toDate: "", preset: "custom" as const },
  setPeriod: vi.fn(),
  formatAmount: (value: number) => value.toFixed(2),
};

it.each(["", "2026-12-09", "2026-12-15"])("keeps the report end date '%s' when selecting the opening", (toDate) => {
  const setPeriod = vi.fn();
  render(
    <LubumbashiManagementOpening {...props} period={{ ...props.period, fromDate: "", toDate }} setPeriod={setPeriod} />
  );
  fireEvent.click(screen.getByRole("button", { name: /Management from Dec 9/ }));
  expect(setPeriod).toHaveBeenCalledWith({ ...props.period, toDate });
});

it("keeps the actual opening separate and uses the period movement only once", () => {
  const report = { periodOpeningNetPosition: -15.12, periodClosingNetPosition: 89.89, netPosition: 105.01 };
  render(<LubumbashiManagementOpening {...props} report={report} />);
  expect(screen.getByText("0.00")).toBeTruthy();
  expect(screen.getByText("105.01")).toBeTruthy();
  expect(screen.getByText(/from -15.12 at the Dec 8 close to 89.89/)).toBeTruthy();
});

it("does not show a management opening before the cutoff, outside Lubumbashi ERP, or without both snapshots", () => {
  const { container, rerender } = render(<LubumbashiManagementOpening {...props} />);
  expect(container.childElementCount).toBe(0);
  const period = { ...props.period, fromDate: "" };
  for (const company of [
    { id: 8, companyType: "erp" },
    { id: 1, companyType: "factory", specialRules: { gc_lshi_position: true } },
  ]) {
    rerender(<LubumbashiManagementOpening {...props} company={company} period={period} />);
    expect(container.childElementCount).toBe(0);
  }
  rerender(<LubumbashiManagementOpening {...props} period={{ ...period, toDate: "2026-12-08" }} />);
  expect(container.childElementCount).toBe(0);
});
