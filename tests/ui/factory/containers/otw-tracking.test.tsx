/**
 * On-the-way container tracking: summary cards and totals as rendered, the
 * table with costs, weights and delays, filters and sort, empty states and
 * the read-only view.
 */
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { card, CONTAINERS, NO_ETA, OFFLOADED, openOtw, visibleContainers } from "./otwFixtures";

async function choose(page: RenderedPage, select: string, option: string): Promise<void> {
  await page.user.click(screen.getByRole("combobox", { name: select }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("OTW tracking", () => {
  it("summarises the active containers with totals per currency", async () => {
    const page = openOtw();
    await screen.findByTestId("row-otw-container-11");
    expect(page.api.callsTo("GET", CONTAINERS)[0].query.get("activeOnly")).toBe("true");

    expect(card("Active containers")).toBe("3");
    expect(card("In transit")).toBe("1");
    expect(screen.getByText("1 arrived")).toBeInTheDocument();
    expect(card("Delayed")).toBe("1");
    expect(card("Total weight")).toBe("25,000 KG");
    expect(card("Total (USD basis)")).toBe("$ 32,600.00");
    expect(card("Total (EUR)")).toBe("€ 8,000.00");
    expect(card("Freight (USD basis)")).toBe("$ 2,500.00");
    expect(screen.queryByText("Freight (EUR)")).not.toBeInTheDocument();

    const list = screen.getByRole("region", { name: "OTW container list" });
    expect(list).toHaveTextContent("3 of 3 active containers");
    expect(list).toHaveTextContent("On time 1");
    expect(list).toHaveTextContent("Overdue 1");
    expect(list).toHaveTextContent("No ETA 1");
    expect(list).toHaveTextContent("Docs 1/3");
    expect(visibleContainers()).toEqual(["OOLU-013", "MSKU-011", "TGHU-012"]);
    expect(screen.queryByText("CMAU-014")).not.toBeInTheDocument();
  });

  it("shows each row's cost, freight, weight, delay, docs and note", async () => {
    const page = openOtw();
    const overdue = await screen.findByTestId("row-otw-container-11");
    const cells = within(overdue)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells.slice(0, 7)).toEqual([
      "2",
      "MSKU-011",
      "Atlas Fibres",
      "10 Jan 20",
      "$ 30,000.00",
      "$ 2,500.00",
      "20,000",
    ]);
    expect(cells[7]).toMatch(/^\d+d$/);
    expect(within(overdue).getByRole("checkbox", { name: "Docs received for MSKU-011" })).toBeChecked();
    expect(within(overdue).getByRole("button", { name: "Edit note for container 11" })).toHaveTextContent(
      'Priority "hot"'
    );

    const arrived = screen.getByTestId("row-otw-container-12");
    expect(arrived).toHaveTextContent("01 Mar 99€ 8,000.00—5,000On time");
    const noEta = screen.getByTestId("row-otw-container-13");
    expect(noEta).toHaveTextContent("OOLU-013—Set ETA...———No ETA");
    expect(within(noEta).getByRole("button", { name: "Edit note for container 13" })).toHaveTextContent("Add note...");
    expect(screen.getByText("Click an ETA or note to edit")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-otw-detailed-view"));
    expect(screen.getByTestId("button-otw-detailed-view")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("columnheader", { name: "Commission" })).toBeInTheDocument();
    expect(within(overdue).getByText("$ 100.00")).toBeInTheDocument();
    expect(within(overdue).getByText("Lusaka")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Compact view/ }));
    expect(screen.queryByRole("columnheader", { name: "Commission" })).not.toBeInTheDocument();
  });

  it("filters by search, supplier and delay, and sorts by ETA", async () => {
    const page = openOtw();
    await screen.findByTestId("row-otw-container-11");
    await page.user.type(screen.getByTestId("input-otw-search"), "tghu");
    expect(visibleContainers()).toEqual(["TGHU-012"]);
    expect(screen.getByTestId("button-otw-filters")).toHaveTextContent("Filters1");
    expect(card("Total weight")).toBe("5,000 KG");
    await page.user.clear(screen.getByTestId("input-otw-search"));

    await choose(page, "Supplier", "Atlas Fibres");
    expect(visibleContainers()).toEqual(["MSKU-011"]);
    await choose(page, "Supplier", "No Supplier");
    expect(visibleContainers()).toEqual(["OOLU-013"]);
    await choose(page, "Supplier", "All suppliers");

    await choose(page, "Status", "Overdue");
    expect(visibleContainers()).toEqual(["MSKU-011"]);
    await choose(page, "Status", "Delayed");
    expect(visibleContainers()).toEqual(["MSKU-011"]);
    await choose(page, "Status", "On time");
    expect(visibleContainers()).toEqual(["TGHU-012"]);
    await choose(page, "Status", "ETA missing");
    expect(visibleContainers()).toEqual(["OOLU-013"]);
    await choose(page, "Status", "All statuses");

    await choose(page, "Sort", "Earliest ETA");
    expect(visibleContainers()).toEqual(["MSKU-011", "TGHU-012", "OOLU-013"]);
    await choose(page, "Sort", "Latest ETA");
    expect(visibleContainers()).toEqual(["TGHU-012", "MSKU-011", "OOLU-013"]);
    await page.user.click(screen.getByTestId("button-clear-filters"));
    expect(visibleContainers()).toEqual(["OOLU-013", "MSKU-011", "TGHU-012"]);
  });

  it("narrows by freight, weight and documents in the filter panel", async () => {
    const page = openOtw();
    await screen.findByTestId("row-otw-container-11");
    await page.user.click(screen.getByTestId("button-otw-filters"));
    expect(screen.getByTestId("button-otw-filters")).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByTestId("button-export-csv")).not.toBeInTheDocument();

    await choose(page, "Freight", "Has freight");
    expect(visibleContainers()).toEqual(["MSKU-011"]);
    await choose(page, "Freight", "No freight");
    expect(visibleContainers()).toEqual(["OOLU-013", "TGHU-012"]);
    await choose(page, "Freight", "All freight");
    await choose(page, "Weight", "No weight");
    expect(visibleContainers()).toEqual(["OOLU-013"]);
    await choose(page, "Weight", "Has weight");
    expect(visibleContainers()).toEqual(["MSKU-011", "TGHU-012"]);
    await choose(page, "Documents", "Docs received");
    expect(visibleContainers()).toEqual(["MSKU-011"]);
    await choose(page, "Documents", "Docs pending");
    expect(visibleContainers()).toEqual(["TGHU-012"]);
    await choose(page, "Freight", "Has freight");
    expect(screen.getByText("No containers match your filters.")).toBeInTheDocument();
    expect(screen.getByText("Showing 0 of 3 containers")).toBeInTheDocument();
    expect(screen.queryByText("Total (USD basis)")).not.toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(visibleContainers()).toHaveLength(3);
  });

  it("shows the empty state when nothing is on the way", async () => {
    openOtw({ rows: [OFFLOADED] });
    expect(await screen.findByText("No containers currently on the way.")).toBeInTheDocument();
  });

  it("falls back to the empty state when the containers cannot be loaded", async () => {
    openOtw({ api: (api) => api.get(CONTAINERS, respond(500, { message: "down" })) });
    expect(await screen.findByText("No containers currently on the way.")).toBeInTheDocument();
  });

  it("shows ETAs, notes and documents read-only to View Only users", async () => {
    const page = openOtw({ role: "View Only", rows: [NO_ETA, OFFLOADED], onEdit: () => undefined });
    const row = await screen.findByTestId("row-otw-container-13");
    expect(within(row).getByTestId("text-eta-13")).toBeDisabled();
    expect(within(row).getByTestId("text-notes-13")).toBeDisabled();
    expect(within(row).getByTestId("text-notes-13")).toHaveTextContent("—");
    expect(within(row).getByRole("checkbox", { name: "Docs received for OOLU-013" })).toBeDisabled();
    expect(within(row).queryByRole("button", { name: "Edit OOLU-013" })).not.toBeInTheDocument();
    expect(screen.queryByText("Click an ETA or note to edit")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
