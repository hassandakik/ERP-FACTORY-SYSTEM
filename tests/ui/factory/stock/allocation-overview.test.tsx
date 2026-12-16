/**
 * Stock Allocation V5 overview: allocated vs available quantities per article,
 * the filters that narrow the table, load/empty/error states and read-only roles.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { ALLOCATION_URL, card, expand, openAllocation, tableRow } from "./allocationFixtures";

function cells(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

describe("Stock allocation overview", () => {
  it("shows stock, expected, loaded and the available balance per article with the totals", async () => {
    const page = openAllocation();
    expect(cells(await tableRow("B2"))).toEqual(["Beta Bales", "B2", "3", "5", "—", "-2need 2 more", ""]);
    expect(cells(await tableRow("A1"))).toEqual(["Alpha Bales", "A1", "20", "12", "5", "+8", ""]);
    expect(cells(await tableRow("Z4"))).toEqual(["Zero Item", "Z4", "0", "0", "—", "0", "—"]);
    // Garbage / wipers rows stay out of the table until asked for.
    expect(screen.queryByTestId("row-v5-W3")).not.toBeInTheDocument();

    expect(card("Total Products")).toBe("4");
    expect(card("Stock Available")).toBe("1,233");
    expect(card("Expected to Load")).toBe("17");
    expect(card("Total Loaded")).toBe("5");
    expect(card("Net Available Balance")).toBe("1,216");
    expect(screen.getByText("1 shortages")).toBeInTheDocument();
    const totalsRow = defined(screen.getByText("Totals").closest("tr"), "getByText('Totals').closest('tr')");
    expect(cells(totalsRow)).toEqual(["Totals (3 products)", "Total", "1233", "17", "5", "+1216", ""]);

    await page.user.click(screen.getByTestId("button-v5-toggle-garbage-wipers"));
    expect(cells(await tableRow("W3"))).toEqual(["Wiper Rags", "W3", "10", "0", "—", "+10", "—"]);
    expect(cells(totalsRow)[0]).toBe("Totals (4 products)");
  });

  it("filters articles by a column rule and keeps the server totals row", async () => {
    const page = openAllocation();
    await tableRow("A1");
    const totalsRow = defined(screen.getByText("Totals").closest("tr"), "getByText('Totals').closest('tr')");
    const before = cells(totalsRow);
    await page.user.click(screen.getByTestId("factory-v5-allocation-desktop-code"));
    const filter = await screen.findByRole("dialog", { name: "Code column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "B2" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    expect(screen.queryByTestId("row-v5-A1")).not.toBeInTheDocument();
    expect(await tableRow("B2")).toBeInTheDocument();
    expect(cells(defined(screen.getByText("Totals").closest("tr"), "getByText('Totals').closest('tr')"))).toEqual(
      before
    );
    expect(card("Total Products")).toBe("4");
  });

  it("lists only the open containers of a proforma with planned and remaining bales", async () => {
    const page = openAllocation();
    const table = await expand(page, "A1");
    expect(table.getByText("PF Alpha")).toBeInTheDocument();
    expect(table.getByText("2 open containers")).toBeInTheDocument();
    expect(table.getByText(/12 planned/)).toBeInTheDocument();
    expect(table.getByText("10 remaining")).toBeInTheDocument();
    expect(table.getByTestId("detail-v5-container-501")).toHaveTextContent("CT-1Draft0/6-6");
    expect(table.getByTestId("detail-v5-container-502")).toHaveTextContent("CT-2Loading2/6-4");
    expect(table.queryByText("CT-OLD")).not.toBeInTheDocument();

    await page.user.click(table.getByTestId("button-v5-edit-proforma-100"));
    expect(page.path()).toBe("/factory/stock-allocation-v5/proformas/100/edit");
  });

  it("narrows the table by search, negative balance and category", async () => {
    const page = openAllocation();
    await tableRow("A1");
    await page.user.type(screen.getByTestId("input-v5-search"), "beta");
    await waitFor(() => expect(screen.queryByTestId("row-v5-A1")).not.toBeInTheDocument());
    expect(screen.getByTestId("row-v5-B2")).toBeInTheDocument();
    // The search is also sent to the server once typing settles.
    await waitFor(() =>
      expect(page.api.callsTo("GET", ALLOCATION_URL).some((call) => call.query.get("search") === "beta")).toBe(true)
    );
    await page.user.click(screen.getByTestId("button-v5-clear-search"));
    await tableRow("A1");

    await page.user.click(screen.getByTestId("button-v5-toggle-negative-only"));
    expect(screen.queryByTestId("row-v5-A1")).not.toBeInTheDocument();
    expect(screen.getByTestId("row-v5-B2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-v5-toggle-negative-only"));

    const categories = screen.getByTestId("select-v5-category-filter");
    await page.user.click(within(categories).getByRole("button", { name: "All Categories" }));
    await page.user.click(within(categories).getByRole("button", { name: "Cotton" }));
    expect(screen.queryByTestId("row-v5-B2")).not.toBeInTheDocument();
    expect(screen.getByTestId("row-v5-Z4")).toBeInTheDocument();
    await page.user.click(within(categories).getByRole("button", { name: "Synthetic" }));
    expect(within(categories).getAllByRole("button")[0]).toHaveTextContent("2 categories");
    await page.user.click(within(categories).getByRole("button", { name: "Select all" }));
    expect(within(categories).getAllByRole("button")[0]).toHaveTextContent("All Categories");
    await page.user.click(within(categories).getByRole("button", { name: "Select all" }));
    expect(within(categories).getAllByRole("button")[0]).toHaveTextContent("2 categories");
    // Clicking elsewhere closes the menu.
    await page.user.click(document.body);
    expect(within(categories).queryByRole("button", { name: "Select all" })).not.toBeInTheDocument();
  });

  it("asks the server to hide zero rows and refreshes on demand", async () => {
    const page = openAllocation();
    await tableRow("A1");
    expect(page.api.callsTo("GET", ALLOCATION_URL)[0].query.get("fullAction")).toBe("1");
    await page.user.click(screen.getByTestId("button-v5-toggle-zero"));
    await waitFor(() =>
      expect(page.api.callsTo("GET", ALLOCATION_URL).some((call) => call.query.get("hideZero") === "true")).toBe(true)
    );
    const before = page.api.callsTo("GET", ALLOCATION_URL).length;
    const refresh = screen.getByTestId("button-v5-refresh");
    await page.user.click(refresh);
    await waitFor(() => expect(page.api.callsTo("GET", ALLOCATION_URL).length).toBe(before + 1));
    // Once the refetch settles the button confirms with a check for 1.5 s, then
    // returns to the refresh icon. Waiting for both keeps the test from ending
    // before the refetch resolves on a slow machine.
    await waitFor(() => expect(refresh.querySelector(".text-success-soft-foreground")).not.toBeNull());
    await waitFor(() => expect(refresh.querySelector(".text-success-soft-foreground")).toBeNull(), { timeout: 4000 });
  });

  it("shows the load error and retries", async () => {
    let fail = true;
    const page = openAllocation({
      api: (api) =>
        api.get(ALLOCATION_URL, () => (fail ? respond(500, { message: "Allocation offline" }) : { rows: [] })),
    });
    expect(await screen.findByText("Allocation offline", {}, { timeout: 8000 })).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(
      await screen.findByText("No data found. Create a proforma with containers to use V5 stock allocation.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("button-v5-export-excel")).toBeDisabled();
  });

  it("lets a View Only user read allocations without any container actions", async () => {
    const page = openAllocation({ role: "View Only" });
    const table = await expand(page, "A1");
    expect(table.getByTestId("detail-v5-container-501")).toBeInTheDocument();
    expect(table.queryByTestId("button-v5-add-containers-100")).not.toBeInTheDocument();
    expect(table.queryByTestId("button-v5-cancel-container-501")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-v5-restore-cancelled")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("hides Create Proforma from Create Only users and opens it for everyone else", async () => {
    openAllocation({ role: "Create Only" });
    await tableRow("A1");
    expect(screen.queryByTestId("button-v5-open-create-proforma")).not.toBeInTheDocument();
  });

  it("opens the full-page proforma builder", async () => {
    const page = openAllocation();
    await page.user.click(await screen.findByTestId("button-v5-open-create-proforma"));
    expect(page.path()).toBe("/factory/stock-allocation-v5/proformas/new");
  });
});
