import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductionDonutPlot } from "@/pages/factory/dailyproductionreport/components/ProductionDonutPlot";

describe("responsive production 3D pie", () => {
  it("uses a proportional viewBox, renders front depth and keeps exact slice values accessible", () => {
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
    const pie = screen.getByTestId("production-pie-3d");
    expect(pie).toHaveAttribute("viewBox", "0 0 152 116");
    expect(pie).toHaveAttribute("preserveAspectRatio", "xMidYMin meet");
    expect(within(pie).getAllByTestId("production-pie-slice")).toHaveLength(2);
    expect(within(pie).getAllByTestId("production-pie-wall")).toHaveLength(2);
    expect(within(pie).getByRole("img", { name: "Grade #1: 420 kg (42.0%)" })).toHaveAttribute("tabindex", "0");
    expect(within(pie).getByRole("img", { name: "Grade #2: 580 kg (58.0%)" })).toBeInTheDocument();
    expect(screen.getByText("1,000 kg")).toBeInTheDocument();
  });

  it("draws a 100 percent slice as a full ellipse, using two valid arcs", () => {
    render(<ProductionDonutPlot slices={[{ name: "Grade #1", value: 420, color: "#6366f1" }]} total={420} />);
    const slice = screen.getByRole("img", { name: "Grade #1: 420 kg (100.0%)" });
    const path = slice.getAttribute("d") ?? "";
    expect(path.match(/A 70 40/g)).toHaveLength(2);
    expect(path).not.toMatch(/NaN|Infinity/);
    expect(screen.getByTestId("production-pie-wall")).toBeInTheDocument();
  });

  it("uses unique gradients for each chart on the same page", () => {
    const slices = [{ name: "Grade #1", value: 420, color: "#6366f1" }];
    render(
      <>
        <ProductionDonutPlot slices={slices} total={420} />
        <ProductionDonutPlot slices={slices} total={420} />
      </>
    );
    const fills = screen.getAllByTestId("production-pie-slice").map((slice) => slice.getAttribute("fill"));
    expect(new Set(fills).size).toBe(2);
  });
});
