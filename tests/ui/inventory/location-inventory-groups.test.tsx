/**
 * Location Inventory: the location grid, a location's stock-group summary with
 * its quantity and value totals, and the filters that narrow it.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openLocation, openLocationInventory, openWarehouseGroups, SHOP, WAREHOUSE } from "./locationInventoryPage";

/** Matches the one element whose whole text is `expected`. */
function exactText(expected: string) {
  return (_: string, element: Element | null) => element?.tagName === "DIV" && element.textContent === expected;
}

function cells(testId: string): string[] {
  return within(screen.getByTestId(testId))
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim() ?? "");
}

describe("Location Inventory – locations and stock groups", () => {
  it("lists the company's locations and filters them by name", async () => {
    const page = openLocationInventory();
    expect(await screen.findByText("2 of 2 locations")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Open inventory for ${SHOP.name}` })).toBeInTheDocument();

    await page.user.type(screen.getByRole("searchbox", { name: "Search inventory locations" }), "shop");
    expect(await screen.findByText("1 of 2 locations")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `Open inventory for ${WAREHOUSE.name}` })).toBeNull();

    await page.user.type(screen.getByRole("searchbox", { name: "Search inventory locations" }), "zzz");
    expect(await screen.findByText("No locations match your search.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "List view" }));
    expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
    expect(page.writes()).toEqual([]);
  });

  it("says when the company has no locations yet", async () => {
    openLocationInventory({ api: (api) => api.get("/api/locations", []) });
    expect(await screen.findByText("No locations found.")).toBeInTheDocument();
  });

  it("totals each stock group's quantity and value, with negative stock lowering the value", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);

    expect(cells("row-group-1")).toEqual(["FRFruit", "2", "14BL", "$ 2.14", "$ 30", ""]);
    expect(cells("row-group-2")).toEqual(["CLClothes", "1", "-2BL", "$ 0", "$ -60", ""]);
    const summary = screen.getByTestId("stock-groups-summary");
    expect(summary).toHaveTextContent("2 Groups");
    expect(summary).toHaveTextContent("3 Items");
    expect(summary).toHaveTextContent("12 BL total");
    expect(summary).toHaveTextContent("$ -30 total value");
    const footer = screen.getByRole("cell", { name: "Total" }).closest("tr") as HTMLElement;
    expect(footer).toHaveTextContent("Total312BL$ -30");
    expect(screen.getByText("Showing 2 of 2 stock groups")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/locations/5/inventory")[0].query.get("profile")).toBe("view");
  });

  it("shows zero-stock items only when asked, re-reading the location with includeZero", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-show-zero"));

    await waitFor(() => expect(cells("row-group-1")[1]).toBe("3"));
    const zeroRequests = page.api
      .callsTo("GET", "/api/locations/5/inventory")
      .filter((call) => call.query.get("includeZero") === "true");
    expect(zeroRequests).toHaveLength(1);
  });

  it("narrows groups by category and by name", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);

    await page.user.click(screen.getByRole("combobox", { name: "Category" }));
    await page.user.click(await screen.findByRole("option", { name: "Winter" }));
    await waitFor(() => expect(screen.queryByTestId("row-group-1")).toBeNull());
    expect(screen.getByTestId("row-group-2")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 2 stock groups")).toBeInTheDocument();

    await page.user.type(screen.getByPlaceholderText("Search stock groups by name..."), "zzz");
    expect(await screen.findByText("No groups match your search.")).toBeInTheDocument();
  });

  it("explains an empty location and offers the zero-stock toggle", async () => {
    const page = openLocationInventory();
    await openLocation(page, SHOP.name);
    expect(
      await screen.findByText('No items with stock. Toggle "Show zero stock" to see all items.')
    ).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-zero"));
    expect(await screen.findByText("No stock items found for this location.")).toBeInTheDocument();
  });

  it("shows no groups when the location's stock cannot load", async () => {
    const page = openLocationInventory({
      api: (api) => api.get("/api/locations/:id/inventory", respond(500, { message: "down" })),
    });
    await openLocation(page);
    expect(
      await screen.findByText('No items with stock. Toggle "Show zero stock" to see all items.')
    ).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("opens a group's items with their values and goes back via the breadcrumb", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("row-group-1"));

    expect(await screen.findByTestId("stock-group-title")).toHaveTextContent("Fruit");
    expect(screen.getByText("2 items · 14 BL total")).toBeInTheDocument();
    expect(screen.getByTestId("row-item-desktop-11")).toHaveTextContent("Apple");
    expect(screen.getByTestId("row-item-desktop-11")).toHaveTextContent("$ 25");
    expect(screen.getByTestId("row-item-desktop-12")).toHaveTextContent("$ 5");

    await page.user.type(screen.getByTestId("input-item-search"), "zzz");
    expect(await screen.findByText("No items match these filters")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: WAREHOUSE.name }));
    expect(await screen.findByTestId("row-group-2")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Locations" }));
    expect(await screen.findByText("2 of 2 locations")).toBeInTheDocument();
  });

  it("opens location movement for a zero balance and offers the same item in a separate Stock Query tab", async () => {
    const page = openLocationInventory({
      stockQueryEnabled: true,
      api: (api) => api.get("/api/inventory/movement", { months: [] }),
    });
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-show-zero"));
    await waitFor(() => expect(cells("row-group-1")[1]).toBe("3"));
    await page.user.click(screen.getByTestId("button-view-all-items"));
    await page.user.click(await screen.findByTestId("link-item-desktop-13"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Pear");
    expect(dialog).toHaveTextContent(WAREHOUSE.name);
    const link = within(dialog).getByRole("link", { name: "Stock Query" });
    expect(link).toHaveAttribute("href", "/stock-query/13");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    const [movement] = page.api.callsTo("GET", "/api/inventory/movement");
    expect(movement.query.get("locationId")).toBe("5");
    expect(movement.query.get("stockItemId")).toBe("13");
    expect(page.path()).toBe("/location-inventory");
  });

  it("opens an item's history from the item list", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("row-group-1"));
    await page.user.click(await screen.findByTestId("link-item-desktop-11"));
    expect(page.path()).toBe("/locations/5/stock-items/11/history");
  });

  it("lists every item with quantity filters in the all-items view", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-view-all-items"));

    expect(await screen.findByTestId("row-item-desktop-21")).toHaveTextContent("Coat");
    expect(screen.getByText(exactText("3 Items·12 BL total·$ -30 total value"))).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-quantity-filter"));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Show negative" }));
    await waitFor(() => expect(screen.queryByTestId("row-item-desktop-11")).toBeNull());
    expect(screen.getByTestId("row-item-desktop-21")).toBeInTheDocument();
    expect(screen.getByTestId("button-quantity-filter")).toHaveTextContent("Quantity (1)");

    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "7" }));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Show negative" }));
    expect(await screen.findByText("No items match the selected quantities")).toBeInTheDocument();
  });

  it("compares opening and closing stock when a movement period is set", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    fireEvent.change(screen.getByLabelText("Movement from"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("Movement to"), { target: { value: "2026-11-30" } });

    await waitFor(() =>
      expect(
        page.api
          .callsTo("GET", "/api/locations/5/inventory")
          .map((call) => call.query.get("asOfDate"))
          .filter(Boolean)
      ).toEqual(expect.arrayContaining(["2026-11-01", "2026-11-30"]))
    );
  });

  it("hides location management from a View Only user", async () => {
    const page = openLocationInventory({ role: "View Only" });
    await screen.findByText("2 of 2 locations");
    expect(screen.queryByTestId("button-create-location")).toBeNull();
    expect(screen.queryByTestId(`button-rename-${WAREHOUSE.id}`)).toBeNull();
    expect(screen.queryByTestId(`button-wa-${WAREHOUSE.id}`)).toBeNull();

    await openWarehouseGroups(page);
    expect(screen.queryByTestId("button-rename-location")).toBeNull();
    expect(screen.queryByTestId("button-send-location-stock-whatsapp")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
