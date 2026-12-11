import type { ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProductionDonutPlot } from "@/pages/factory/dailyproductionreport/components/ProductionDonutPlot";

const resize = vi.hoisted(() => ({
  notify: undefined as ((width: number, height: number) => void) | undefined,
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children, onResize }: {
    children: ReactNode;
    onResize: (width: number, height: number) => void;
  }) => {
    resize.notify = onResize;
    return <div>{children}</div>;
  },
  PieChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Pie: ({ innerRadius, outerRadius }: { innerRadius: number | string; outerRadius: number | string }) => (
    <div data-testid="pie-radii" data-inner-radius={innerRadius} data-outer-radius={outerRadius} />
  ),
  Cell: () => null,
  Tooltip: () => null,
}));

describe("responsive production donut", () => {
  it("uses the measured smaller dimension, leaving space around the full circle as the window resizes", () => {
    render(<ProductionDonutPlot slices={[{ name: "Grade #1", value: 420, color: "#6366f1" }]} total={420} />);
    const pie = screen.getByTestId("pie-radii");
    expect(pie).toHaveAttribute("data-outer-radius", "94%");

    for (const [width, height, expected] of [[144, 144, 69], [110, 144, 52], [144, 90, 42], [80, 80, 37], [144, 144, 69]]) {
      act(() => resize.notify!(width, height));
      expect(Number(pie.getAttribute("data-outer-radius"))).toBe(expected);
      expect(Number(pie.getAttribute("data-inner-radius"))).toBeCloseTo(expected * 0.65);
      expect(expected * 2).toBeLessThanOrEqual(Math.min(width, height) - 6);
    }
    expect(screen.getByText("420 kg")).toBeInTheDocument();
  });
});
