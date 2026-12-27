import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductionDonutPlot } from "@/pages/factory/dailyproductionreport/components/ProductionDonutPlot";

/** [length of the arc, space to the next repeat], both in percent of the ring. */
const dash = (slice: Element) => (slice.getAttribute("stroke-dasharray") ?? "").split(" ").map(Number);

describe("responsive production donut", () => {
  it("uses a proportional viewBox and keeps exact slice values accessible", () => {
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
    const donut = screen.getByTestId("production-donut");
    expect(donut).toHaveAttribute("viewBox", "0 0 120 120");
    expect(donut).toHaveAttribute("preserveAspectRatio", "xMidYMid meet");
    expect(within(donut).getAllByTestId("production-pie-slice")).toHaveLength(2);
    expect(within(donut).getByRole("img", { name: "Grade #1: 420 kg (42.0%)" })).toHaveAttribute("tabindex", "0");
    expect(within(donut).getByRole("img", { name: "Grade #2: 580 kg (58.0%)" })).toBeInTheDocument();
    expect(screen.getByText("1,000 kg")).toBeInTheDocument();
  });

  it("starts each slice where the one before it ends", () => {
    render(
      <ProductionDonutPlot
        slices={[
          { name: "Grade #1", value: 420, color: "#6366f1" },
          { name: "Grade #2", value: 580, color: "#d97706" },
        ]}
        total={1000}
      />
    );
    const [first, second] = screen.getAllByTestId("production-pie-slice");
    expect(Number(first.getAttribute("stroke-dashoffset"))).toBeCloseTo(0);
    expect(Number(second.getAttribute("stroke-dashoffset"))).toBeCloseTo(-42);
    expect(dash(first)[0]).toBeCloseTo(41.2);
    expect(dash(second)[0]).toBeCloseTo(57.2);
  });

  it("draws a 100 percent slice as a closed ring", () => {
    render(<ProductionDonutPlot slices={[{ name: "Grade #1", value: 420, color: "#6366f1" }]} total={420} />);
    expect(dash(screen.getByRole("img", { name: "Grade #1: 420 kg (100.0%)" }))).toEqual([100, 0]);
  });

  it("keeps a very small slice visible", () => {
    render(
      <ProductionDonutPlot
        slices={[
          { name: "Grade #1", value: 9990, color: "#6366f1" },
          { name: "Grade #2", value: 10, color: "#d97706" },
        ]}
        total={10000}
      />
    );
    expect(dash(screen.getByRole("img", { name: "Grade #2: 10 kg (0.1%)" }))[0]).toBeGreaterThan(0);
  });
});
