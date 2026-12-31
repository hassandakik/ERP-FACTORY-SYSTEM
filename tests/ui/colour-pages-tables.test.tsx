/** What the coloured pages add to their lists: negative stock per location, tracking totals and the folded mix checks. */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StatCard } from "@/components/StatCard";
import { LocationListTable } from "@/pages/location-inventory/LocationListTable";
import type { InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import { ContainerTableTotals } from "@/pages/git-containers/ContainerTableTotals";
import { OTW_COLS, type OtwColId } from "@/pages/git-containers/gitContainerTypes";

const place = (id: number, name: string, linked = false): InventoryLocation => ({
  id,
  name,
  code: `L${id}`,
  city: null,
  state: null,
  country: null,
  whatsappGroupChatId: linked ? "group" : null,
  whatsappStockReportsEnabled: linked,
});

describe("the location list", () => {
  const locations = [place(1, "Main", true), place(2, "Shop")];
  const show = (negativeItems: ReadonlyMap<number, number> | undefined, showStatus = true) =>
    render(
      <LocationListTable locations={locations} negativeItems={negativeItems} showStatus={showStatus} onOpen={vi.fn()} />
    );

  it("shows how many items are below zero in each location", () => {
    show(new Map([[1, 3]]));
    expect(screen.getByTestId("card-location-1")).toHaveTextContent(/3 negative items.*Linked.*On/);
    expect(screen.getByTestId("card-location-2")).toHaveTextContent(/No negative stock.*Not linked.*Off/);
  });

  it("does not claim there is no negative stock before the count is known", () => {
    show(undefined);
    expect(screen.queryByText("No negative stock")).toBeNull();
  });

  it("keeps the manager columns from POS users", () => {
    show(undefined, false);
    expect(within(screen.getByTestId("card-location-1")).queryByText("Linked")).toBeNull();
  });
});

describe("the tracking totals", () => {
  const columns = (...hidden: OtwColId[]) =>
    Object.fromEntries(OTW_COLS.map(({ id }) => [id, !hidden.includes(id)])) as Record<OtwColId, boolean>;
  const show = (colVis: Record<OtwColId, boolean>) =>
    render(
      <table>
        <ContainerTableTotals colVis={colVis} totals={{ cost: "$90", transportFee: "$8", dutyFee: "$7" }} />
      </table>
    );
  const width = () =>
    within(screen.getByRole("row"))
      .getAllByRole("cell")
      .reduce((sum, cell) => sum + (cell as HTMLTableCellElement).colSpan, 0);

  it("fills every column of the table, with the hidden ones left out", () => {
    show(columns("transportFee", "shopName"));
    expect(screen.getByRole("row")).toHaveTextContent("Total$90$7");
    expect(width()).toBe(OTW_COLS.length);
  });

  it("shows no total row when every money column is hidden", () => {
    show(columns("cost", "transportFee", "dutyFee"));
    expect(screen.queryByRole("row")).toBeNull();
  });
});

it("keeps a filled card a button that says whether its filter is on", () => {
  render(<StatCard filled title="We owe" value="$5" tone="destructive" onClick={vi.fn()} selected />);
  expect(screen.getByRole("button", { name: "We owe: $5" })).toHaveAttribute("aria-pressed", "true");
});
