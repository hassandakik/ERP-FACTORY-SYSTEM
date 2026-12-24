/** Stock Query – Factory: archived locations stay out of the Location filter until asked for. */
import { useState } from "react";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StockQueryLocationFilter } from "@/pages/factory/stock-query-workspace/StockQueryLocationFilter";
import type { LocationOption } from "@/pages/factory/stock-query-workspace/useFactoryStockQueryWorkspaceState";
import { renderPage } from "../../pageHarness";

const LOCATIONS: LocationOption[] = [
  { id: 1, name: "Main", active: true },
  { id: 2, name: "Old Yard", active: false },
];

function Harness({ initial = "", locations = LOCATIONS }: { initial?: string; locations?: LocationOption[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <StockQueryLocationFilter locations={locations} value={value} onChange={setValue} />
      <output data-testid="selected-location">{value}</output>
    </>
  );
}

const options = async (user: ReturnType<typeof renderPage>["user"]) => {
  await user.click(screen.getByLabelText("Location"));
  const names = (await screen.findAllByRole("option")).map((option) => option.textContent);
  await user.keyboard("{Escape}");
  return names;
};

describe("Stock query location filter", () => {
  it("hides archived locations until Show archived is ticked", async () => {
    const page = renderPage(<Harness />);
    expect(await options(page.user)).toEqual(["All locations", "Main"]);

    await page.user.click(screen.getByTestId("checkbox-show-archived-locations"));
    expect(await options(page.user)).toEqual(["All locations", "Main", "Old Yard (archived)"]);

    await page.user.click(screen.getByLabelText("Location"));
    await page.user.click(await screen.findByRole("option", { name: "Old Yard (archived)" }));
    expect(screen.getByTestId("selected-location")).toHaveTextContent("2");
  });

  it("keeps an archived location that is already selected, and offers no switch when none are archived", async () => {
    const page = renderPage(<Harness initial="2" />);
    expect(await options(page.user)).toEqual(["All locations", "Main", "Old Yard (archived)"]);
    page.unmount();

    renderPage(
      <Harness
        locations={[
          { id: 1, name: "Main", active: true },
          { id: 3, name: "Legacy" },
        ]}
      />
    );
    expect(screen.queryByTestId("checkbox-show-archived-locations")).not.toBeInTheDocument();
  });
});
