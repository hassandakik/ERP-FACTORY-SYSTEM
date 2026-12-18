/**
 * The Stock Transfer Order inventory matrix: choosing source locations, the
 * per-group and per-item quantities by location, and adding quantities to the
 * order through the picker, with the running item and bale totals.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { JEANS, SHIRTS, SHOES, WAREHOUSE, YARD } from "./stoFixtures";
import { addFromMatrix, expandGroup, openOrder, orderRows, waitForOrderRows } from "./stoPage";

describe("Stock Transfer Order matrix", () => {
  it("asks for source locations first and loads nothing until one is chosen", async () => {
    const page = openOrder();
    expect(await screen.findByText("Select source locations to view inventory")).toBeInTheDocument();
    expect(screen.getByTestId("button-select-sources")).toHaveTextContent("Source Locations (0)");
    expect(page.api.callsTo("GET", "/api/location-summary")).toHaveLength(0);
    expect(screen.getByText("Add an item")).toBeInTheDocument();
    expect(screen.getByTestId("button-process-order")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("shows the chosen locations as columns and each group's quantity per location", async () => {
    const page = openOrder();
    await page.user.click(await screen.findByRole("button", { name: "Select Locations" }));
    const dialog = await screen.findByRole("dialog", { name: "Select Source Locations" });
    await page.user.click(within(dialog).getByText("Yard"));
    await page.user.click(within(dialog).getByRole("checkbox", { name: "Warehouse" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Done" }));

    expect(screen.getByTestId("button-select-sources")).toHaveTextContent("Source Locations (2)");
    const table = await screen.findByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);
    expect(headers).toEqual(["Item", "Yard", "Warehouse"]);

    const clothing = screen.getByTestId("group-row-100");
    expect(
      within(clothing)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Clothing2", "52", "5"]);
    const footwear = screen.getByTestId("group-row-200");
    expect(
      within(footwear)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Footwear1", "-", "7"]);

    const requested = page.api.callsTo("GET", "/api/location-summary").map((call) => call.query.get("locationIds"));
    expect(requested).toEqual(["1", "1,2"]);
    expect(JSON.parse(window.localStorage.getItem("stockTransferOrder_selectedLocations") ?? "[]")).toEqual([1, 2]);
  });

  it("unticks a source location to drop its column", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    await screen.findByTestId("group-row-100");
    await page.user.click(screen.getByTestId("button-select-sources"));
    const dialog = await screen.findByRole("dialog", { name: "Select Source Locations" });
    await page.user.click(within(dialog).getByRole("checkbox", { name: "Warehouse" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Item", "Yard"])
    );
  });

  it("shows placeholders while the inventory loads", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const page = openOrder({
      sources: [YARD.id],
      api: (api) =>
        api.get("/api/location-summary", async () => {
          await gate;
          return { stockGroups: [], grandTotals: {}, asOfDate: "2026-12-01" };
        }),
    });
    expect(await screen.findByText("Inventory Matrix")).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", "/api/location-summary")).toHaveLength(1));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Select source locations to view inventory")).toBeNull();
    release();
    expect(await screen.findByRole("columnheader", { name: "Yard" })).toBeInTheDocument();
  });

  it("shows an empty grid when the inventory cannot load", async () => {
    openOrder({
      sources: [YARD.id],
      api: (api) => api.get("/api/location-summary", respond(500, { message: "down" })),
    });
    expect(await screen.findByRole("columnheader", { name: "Yard" })).toBeInTheDocument();
    expect(screen.queryByTestId(/^group-row-/)).toBeNull();
  });

  it("expands a group into its items, sorted by name, with stockless cells disabled", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    await expandGroup(page, "Clothing");
    const rows = screen.getAllByTestId(/^item-row-/).map((row) => row.getAttribute("data-testid"));
    expect(rows).toEqual([`item-row-${JEANS.id}`, `item-row-${SHIRTS.id}`]);
    expect(screen.getByTestId(`cell-item-${SHIRTS.id}-loc-${YARD.id}`)).toHaveTextContent("40");
    expect(screen.getByTestId(`cell-item-${JEANS.id}-loc-${WAREHOUSE.id}`)).toHaveTextContent("-");
    expect(screen.getByTestId(`cell-item-${JEANS.id}-loc-${WAREHOUSE.id}`)).toBeDisabled();

    await page.user.click(screen.getByText("Clothing"));
    expect(screen.queryByTestId(/^item-row-/)).toBeNull();
  });

  it("adds picked quantities to the order and totals items and bales", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, SHIRTS.id, YARD.id, "15");
    expect(await screen.findByText("15 bale of Shirts added")).toBeInTheDocument();
    await addFromMatrix(page, SHIRTS.id, YARD.id, "5");
    await expandGroup(page, "Footwear");
    await addFromMatrix(page, SHOES.id, WAREHOUSE.id, "7");

    await waitForOrderRows(2);
    // Sorted by source location name: Warehouse before Yard.
    expect(orderRows()).toEqual(["ShoesFrom: Warehouse | 7 bale", "ShirtsFrom: Yard | 20 bale"]);
    expect(screen.getByText("Total Bales:").nextSibling).toHaveTextContent("27");
    expect(screen.getByTestId("transfer-order-actions")).toHaveTextContent("2 items · 27 bales");
    expect(within(screen.getByTestId("transfer-order-actions")).getByText("Choose destination")).toBeInTheDocument();
  });

  it("refuses more than the location holds and adds nothing", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await expandGroup(page, "Clothing");
    await page.user.click(await screen.findByTestId(`cell-item-${JEANS.id}-loc-${YARD.id}`));
    const dialog = await screen.findByRole("dialog", { name: "Add to Order" });
    expect(dialog).toHaveTextContent("Available: 12 bale");
    await page.user.type(within(dialog).getByLabelText("Quantity"), "13");
    expect(within(dialog).getByText("Exceeds available stock")).toBeInTheDocument();
    expect(within(dialog).getByTestId("button-confirm-add")).toBeDisabled();
    await page.user.type(within(dialog).getByLabelText("Quantity"), "{Enter}");
    expect(await screen.findByText("Exceeds Available Stock")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to Order" })).toBeNull());
    expect(orderRows()).toEqual([]);
  });

  it("explains a zero quantity entered with Enter", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await expandGroup(page, "Clothing");
    await page.user.click(await screen.findByTestId(`cell-item-${JEANS.id}-loc-${YARD.id}`));
    const dialog = await screen.findByRole("dialog", { name: "Add to Order" });
    await page.user.type(within(dialog).getByLabelText("Quantity"), "0{Enter}");
    expect(await screen.findByText("Please enter a non-zero quantity")).toBeInTheDocument();
    expect(within(dialog).getByTestId("button-confirm-add")).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to Order" })).toBeNull());
  });

  it("removes a line from the order", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, JEANS.id, YARD.id, "2");
    await addFromMatrix(page, SHIRTS.id, YARD.id, "3");
    await waitForOrderRows(2);
    await page.user.click(within(screen.getByTestId("order-item-0")).getByRole("button", { name: "Remove" }));
    expect(orderRows()).toEqual(["ShirtsFrom: Yard | 3 bale"]);
    expect(screen.getByTestId("transfer-order-actions")).toHaveTextContent("1 items · 3 bales");
  });
});
