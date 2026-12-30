import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductionDonutPlot } from "@/pages/factory/dailyproductionreport/components/ProductionDonutPlot";

describe("responsive production ring chart", () => {
  it("uses a proportional viewBox, and keeps exact slice values accessible", () => {
    render(
      <ProductionDonutPlot
        slices={[
          { name: "Grade #1", value: 420, color: "#6366f1" },
          { name: "Grade #2", value: 580, color: "#d97706" },
          { name: "Empty", value: 0, color: "#64748b" },
        ]}
        total={1000}
      />
    );
    const pie = screen.getByTestId("production-donut");
    expect(pie).toHaveAttribute("viewBox", "0 0 120 120");
    expect(pie).toHaveAttribute("preserveAspectRatio", "xMidYMid meet");
    expect(within(pie).getAllByTestId("production-pie-slice")).toHaveLength(2);
    expect(within(pie).getByRole("img", { name: "Grade #1: 420 kg (42.0%)" })).toHaveAttribute("tabindex", "0");
    expect(within(pie).getByRole("img", { name: "Grade #2: 580 kg (58.0%)" })).toBeInTheDocument();
    expect(screen.getByText("1,000 kg")).toBeInTheDocument();
  });

  it("draws a 100 percent slice as a full ring, using two valid arcs a side", () => {
    render(<ProductionDonutPlot slices={[{ name: "Grade #1", value: 420, color: "#6366f1" }]} total={420} />);
    const slice = screen.getByRole("img", { name: "Grade #1: 420 kg (100.0%)" });
    const path = slice.getAttribute("d") ?? "";
    expect(path.match(/A 58 58/g)).toHaveLength(2);
    expect(path.match(/A 42 42/g)).toHaveLength(2);
    expect(path).not.toMatch(/NaN|Infinity/);
  });

  it("draws each slice in the colour its legend row shows", () => {
    render(<ProductionDonutPlot slices={[{ name: "Grade #1", value: 420, color: "#6366f1" }]} total={420} />);
    expect(screen.getByTestId("production-pie-slice")).toHaveAttribute("fill", "#6366f1");
  });
});
