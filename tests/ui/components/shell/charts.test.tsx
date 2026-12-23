/** The shared chart frame: colours, legend names and what the hover card says. */
import { BadgeDollarSign } from "lucide-react";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChartContainer, ChartLegendContent, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ChartContext, getPayloadConfigFromPayload } from "@/components/ui/chartContext";
import { renderPage } from "../../pageHarness";

const config: ChartConfig = {
  sales: { label: "Sales", color: "#123456" },
  cost: { label: "Cost", theme: { light: "#111111", dark: "#eeeeee" } },
  profit: { label: "Profit", icon: BadgeDollarSign },
  June: { label: "June 2026" },
};
const point = (name: string, value: number | string, over: object = {}) => ({
  graphicalItemId: name,
  name,
  dataKey: name,
  value,
  color: "#123456",
  payload: { fill: "#123456" },
  ...over,
});
type TooltipProps = Partial<React.ComponentProps<typeof ChartTooltipContent>>;
/** ResponsiveContainer draws nothing in a zero-sized page, so the hover card and legend get the chart's context directly. */
function renderInChart(ui: React.ReactElement) {
  return renderPage(<ChartContext.Provider value={{ config }}>{ui}</ChartContext.Provider>);
}
const renderTooltip = (props: TooltipProps) => renderInChart(<ChartTooltipContent active {...props} />);

describe("Charts", () => {
  it("announces the chart by name and gives each series its colour in both themes", () => {
    const { container } = renderPage(
      <ChartContainer id="results" config={config} chartLabel="Monthly results">
        <svg />
      </ChartContainer>
    );
    expect(screen.getByRole("img", { name: "Monthly results" })).toHaveAttribute("data-chart", "chart-results");
    const css = container.querySelector("style")?.textContent ?? "";
    expect(css).toContain("--color-sales: #123456");
    expect(css).toContain("--color-cost: #111111");
    expect(css).toContain("--color-cost: #eeeeee");
  });

  it("refuses to render a hover card outside a chart", () => {
    expect(() => renderPage(<ChartLegendContent payload={[]} />)).toThrow(
      "useChart must be used within a <ChartContainer />"
    );
  });

  it("finds a series by the row's own key before falling back to the series name", () => {
    expect(getPayloadConfigFromPayload(config, { kind: "sales" }, "kind")).toBe(config.sales);
    expect(getPayloadConfigFromPayload(config, { payload: { kind: "cost" } }, "kind")).toBe(config.cost);
    expect(getPayloadConfigFromPayload(config, { payload: null }, "profit")).toBe(config.profit);
    expect(getPayloadConfigFromPayload(config, "sales", "sales")).toBeUndefined();
  });

  it("lists every series with its label and formatted value", () => {
    renderTooltip({ label: "June", payload: [point("sales", 1234567), point("profit", "n/a"), point("other", 0)] });
    expect(screen.getByText("June 2026")).toBeInTheDocument();
    expect(screen.getByText("Sales").parentElement?.parentElement).toHaveTextContent("Sales1,234,567");
    expect(screen.getByText("n/a")).toBeInTheDocument();
    expect(screen.getByText("other").parentElement?.parentElement).toHaveTextContent("other0");
  });

  it("nests the heading beside a single line series and uses the series icon", () => {
    const { container } = renderTooltip({ label: "June", indicator: "line", payload: [point("profit", 5)] });
    expect(screen.getByText("June 2026").closest("div")?.parentElement).toHaveTextContent("June 2026Profit");
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("lets a screen format the heading and the values itself", () => {
    renderTooltip({
      label: "June",
      indicator: "dashed",
      color: "red",
      labelFormatter: (label) => <>Month: {label}</>,
      formatter: (value, name) => <span>{`${String(name)} is ${String(value)}`}</span>,
      payload: [point("sales", 10), point("cost", 4)],
    });
    expect(screen.getByText(/Month:/)).toHaveTextContent("Month: June 2026");
    expect(screen.getByText("sales is 10")).toBeInTheDocument();
  });

  it("can hide the heading and the colour marks, and shows nothing when not hovering", () => {
    const shown = renderTooltip({ label: "June", hideLabel: true, hideIndicator: true, payload: [point("sales", 10)] });
    expect(screen.queryByText("June 2026")).not.toBeInTheDocument();
    expect(shown.container.querySelector("[style*='--color-bg']")).toBeNull();
    shown.unmount();
    renderTooltip({ active: false, payload: [point("sales", 10)] });
    expect(screen.queryByText("Sales")).not.toBeInTheDocument();
  });

  it("heads the card with the series label when a label key is given", () => {
    renderTooltip({ labelKey: "kind", payload: [point("cost", 4, { payload: { kind: "sales" } })] });
    expect(screen.getByText("Sales")).toBeInTheDocument();
    expect(screen.getByText("Cost")).toBeInTheDocument();
  });

  it("names every series in the legend, with its icon unless hidden", () => {
    const payload = [
      { value: "a", dataKey: "sales", color: "#123456" },
      { value: "b", dataKey: "profit", color: "#654321" },
    ];
    const legend = renderInChart(<ChartLegendContent payload={payload} verticalAlign="top" />);
    expect(legend.container).toHaveTextContent("SalesProfit");
    expect(legend.container.querySelectorAll("svg")).toHaveLength(1);
    legend.unmount();
    const plain = renderInChart(<ChartLegendContent payload={payload} hideIcon />);
    expect(plain.container.querySelectorAll("svg")).toHaveLength(0);
  });
});
