/**
 * Stock Items list: loading the paged items with their group, grade, category
 * and aliases, filtering (sent to the server), error and empty states, and
 * creating or editing an item with the exact request.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { APPLE, BANANA, choose, itemsPage, openStockItems, waitForItems } from "./stockItemsPage";

describe("Stock Items – list", () => {
  it("shows each item with its group, grade, category, aliases and status", async () => {
    const page = openStockItems();
    await waitForItems();
    const apple = screen.getByTestId("row-stock-item-1");
    expect(within(apple).getByTestId("name-1")).toHaveTextContent("AppleA1 · BL");
    expect(within(apple).getByTestId("group-1")).toHaveTextContent("Fruit");
    expect(within(apple).getByTestId("grade-1")).toHaveTextContent("Grade A");
    expect(within(apple).getByTestId("category-1")).toHaveTextContent("Summer");
    expect(within(apple).getByTestId("aliases-1")).toHaveTextContent("OLD-A");
    expect(within(apple).getByTestId("status-1")).toHaveTextContent("Active");
    expect(screen.getByTestId("status-2")).toHaveTextContent("Inactive");
    expect(screen.getByTestId("group-2")).toHaveTextContent("—");
    expect(screen.getByTestId("stock-total-items")).toHaveTextContent("2");
    expect(screen.getByTestId("stock-category-count")).toHaveTextContent("2");
    expect(page.api.callsTo("GET", "/api/stock-items")[0].url).toBe("/api/stock-items?page=1&pageSize=100");
  });

  it("splits the found items into active and inactive ones", async () => {
    openStockItems({
      api: (api) =>
        api.get("/api/stock-items", ({ query }) =>
          query.get("active") === "false" ? { ...itemsPage([BANANA]), total: 7 } : { ...itemsPage([APPLE]), total: 248 }
        ),
    });
    await waitFor(() => expect(screen.getByTestId("stock-active-count")).toHaveTextContent("241"));
    expect(screen.getByTestId("stock-inactive-count")).toHaveTextContent("7");
    expect(screen.getByTestId("stock-total-items")).toHaveTextContent("248");
  });

  it("offers a retry when the items cannot load", async () => {
    const page = openStockItems({ api: (api) => api.get("/api/stock-items", respond(500, { message: "down" })) });
    expect(await screen.findByTestId("stock-items-error")).toBeInTheDocument();
    page.api.get("/api/stock-items", itemsPage([APPLE]));
    await page.user.click(within(screen.getByTestId("stock-items-error")).getByRole("button"));
    expect(await screen.findByTestId("row-stock-item-1")).toBeInTheDocument();
  });

  it("sends the search and filters to the server and can reset them", async () => {
    const page = openStockItems();
    await waitForItems();
    await page.user.type(screen.getByTestId("input-search"), "app");
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/stock-items").some((call) => call.query.get("search") === "app")).toBe(true)
    );
    await choose(page, "Stock group", "Fruit");
    await choose(page, "Grade", "Grade A");
    await choose(page, "Category", "Winter");
    await waitFor(() => {
      const last = page.api
        .callsTo("GET", "/api/stock-items")
        .filter((call) => call.query.get("active") === null)
        .at(-1);
      expect(Object.fromEntries(last?.query ?? [])).toEqual({
        page: "1",
        pageSize: "100",
        search: "app",
        stockGroupId: "1",
        gradeId: "2",
        categoryId: "4",
      });
    });

    await page.user.click(await screen.findByTestId("button-reset-filters"));
    expect(screen.getByTestId("input-search")).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Stock group" })).toHaveTextContent("All Groups");
    expect(await screen.findByTestId("row-stock-item-2")).toBeInTheDocument();
  });

  it("loads a column's values from the server and filters the list by the chosen ones", async () => {
    const page = openStockItems({
      api: (api) =>
        api.get("/api/stock-items", ({ query }) => {
          if (query.has("headerField")) return { values: ["Fruit", null], nextOffset: null };
          return query.has("page") ? itemsPage([APPLE, BANANA]) : [APPLE, BANANA];
        }),
    });
    await waitForItems();
    await page.user.click(screen.getByTestId("stock-column-filter-table-group"));
    const values = await screen.findByLabelText("Group values");
    await waitFor(() => expect(within(values).getAllByRole("checkbox")).toHaveLength(2));
    const lookup = page.api.callsTo("GET", "/api/stock-items").find((call) => call.query.has("headerField"));
    expect(Object.fromEntries(lookup?.query ?? [])).toMatchObject({ headerField: "group", headerOffset: "0" });
    await page.user.click(within(values).getAllByRole("checkbox")[1]);
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      const last = page.api
        .callsTo("GET", "/api/stock-items")
        .filter((call) => !call.query.has("headerField"))
        .at(-1);
      expect(JSON.parse(last?.query.get("headerFilters") ?? "{}")).toEqual({
        filters: { group: { mode: "exclude", values: [null] } },
        conditions: {},
      });
    });
  });

  it("reports a column whose values cannot load", async () => {
    const page = openStockItems({
      api: (api) =>
        api.get("/api/stock-items", ({ query }) => {
          if (query.has("headerField")) return respond(500, { message: "down" });
          return query.has("page") ? itemsPage([APPLE, BANANA]) : [APPLE, BANANA];
        }),
    });
    await waitForItems();
    await page.user.click(screen.getByTestId("stock-column-filter-table-group"));
    expect(await screen.findByRole("button", { name: "Could not load values. Retry" })).toBeInTheDocument();
  });

  it("switches to the grid layout", async () => {
    const page = openStockItems();
    await waitForItems();
    await page.user.click(screen.getByTestId("button-stock-grid-view"));
    expect(await screen.findByTestId("grid-stock-item-1")).toHaveTextContent("Apple");
    expect(screen.queryByTestId("row-stock-item-1")).toBeNull();
  });

  it("creates a stock item with the exact request", async () => {
    const page = openStockItems({ api: (api) => api.post("/api/stock-items", { ...APPLE, id: 9 }) });
    await waitForItems();
    await page.user.click(screen.getByTestId("button-add-item"));
    const dialog = await screen.findByRole("dialog", { name: "Add Stock Item" });
    await page.user.type(within(dialog).getByTestId("input-code"), "P1");
    await page.user.type(within(dialog).getByTestId("input-name"), "Pear");
    await page.user.type(within(dialog).getByTestId("input-uom"), "BL");
    await page.user.click(within(dialog).getByTestId("select-stock-group"));
    await page.user.click(await screen.findByRole("option", { name: "Fruit" }));
    await page.user.click(within(dialog).getByTestId("button-create"));

    await waitFor(() => expect(page.sent("POST", "/api/stock-items")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-items")[0]).toEqual({
      code: "P1",
      name: "Pear",
      uom: "BL",
      stockGroupId: 1,
      gradeId: null,
      categoryId: null,
      sellingPrice: "0.00",
      openingQty: "0",
      openingRate: "0.00",
      openingValue: "0.00",
      reorderLevel: "0",
      active: true,
      companyId: 1,
    });
    expect(await screen.findAllByText("The stock item has been created successfully.")).not.toHaveLength(0);
  });

  it("will not create an item without a stock group", async () => {
    const page = openStockItems();
    await waitForItems();
    await page.user.click(screen.getByTestId("button-add-item"));
    const dialog = await screen.findByRole("dialog", { name: "Add Stock Item" });
    await page.user.type(within(dialog).getByTestId("input-code"), "P1");
    await page.user.type(within(dialog).getByTestId("input-name"), "Pear");
    await page.user.type(within(dialog).getByTestId("input-uom"), "BL");
    await page.user.click(within(dialog).getByTestId("button-create"));
    expect(await within(dialog).findByText("Stock Group is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("edits an item and sends the changed fields", async () => {
    const page = openStockItems({
      api: (api) => {
        api.get(/^\/api\/stock-items\/\d+$/, APPLE);
        api.patch("/api/stock-items/:id", APPLE);
      },
    });
    await waitForItems();
    await page.user.click(screen.getByTestId("button-edit-1"));
    const dialog = await screen.findByRole("dialog", { name: "Edit Stock Item" });
    const name = within(dialog).getByTestId("input-name");
    await waitFor(() => expect(name).toHaveValue("Apple"));
    await page.user.clear(name);
    await page.user.type(name, "Green Apple");
    await page.user.click(within(dialog).getByTestId("button-save"));

    await waitFor(() => expect(page.sent("PATCH", "/api/stock-items/1")).toEqual([{ name: "Green Apple" }]));
  });

  it("selects items and offers bulk actions", async () => {
    const page = openStockItems();
    await waitForItems();
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete 2");
    await page.user.click(screen.getByTestId("checkbox-2"));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete 1");
  });

  it("keeps a View Only user from changing or deleting existing items", async () => {
    const page = openStockItems({ role: "View Only" });
    await waitForItems();
    await page.user.click(screen.getByTestId("checkbox-1"));
    expect(screen.getByTestId("button-delete-selected")).toBeDisabled();
    expect(screen.getByTestId("button-assign-category")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-manage-dropdown"));
    expect(await screen.findByTestId("menu-adjust-stock")).toHaveAttribute("data-disabled");
    expect(screen.getByTestId("menu-manage-categories")).toHaveAttribute("data-disabled");
    expect(page.writes()).toEqual([]);
  });

  it("selects, opens and edits items from the phone card list", async () => {
    const page = openStockItems({ api: (api) => api.get(/^\/api\/stock-items\/\d+$/, APPLE) });
    await waitForItems();
    await page.user.click(screen.getByTestId("checkbox-select-all-mobile"));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete 2");
    await page.user.click(screen.getByTestId("checkbox-mobile-2"));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete 1");

    await page.user.click(screen.getByTestId("button-edit-mobile-1"));
    const dialog = await screen.findByRole("dialog", { name: "Edit Stock Item" });
    await waitFor(() => expect(within(dialog).getByTestId("input-name")).toHaveValue("Apple"));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await page.user.click(screen.getByTestId("name-mobile-1"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Apple");
  });
});
