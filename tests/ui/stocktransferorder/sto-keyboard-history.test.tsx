/**
 * Keyboard use of the inventory matrix (arrows move, Space adds, Enter opens
 * the cell's stock movement) and the stock movement and month detail dialogs.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { FakeApi } from "../fakeApi";
import { JEANS, SHIRTS, WAREHOUSE, YARD } from "./stoFixtures";
import { expandGroup, openOrder } from "./stoPage";

const zeroMonth = (month: number, monthName: string) => ({
  month,
  monthName,
  openingQty: 0,
  openingRate: 0,
  openingValue: 0,
  inwardQty: 0,
  inwardRate: 0,
  inwardValue: 0,
  outwardQty: 0,
  outwardRate: 0,
  outwardValue: 0,
  closingQty: 0,
  closingRate: 0,
  closingValue: 0,
});

const HISTORY = {
  monthlyData: [
    zeroMonth(1, "January"),
    {
      ...zeroMonth(2, "February"),
      openingQty: 10,
      openingRate: 20,
      openingValue: 200,
      inwardQty: 30,
      inwardRate: 25,
      inwardValue: 750,
      outwardQty: 0,
      closingQty: 40,
      closingRate: 23.75,
      closingValue: 950,
    },
  ],
  grandTotal: {
    ...zeroMonth(0, "Total"),
    openingQty: 10,
    openingRate: 20,
    openingValue: 200,
    inwardQty: 30,
    inwardRate: 25,
    inwardValue: 750,
    closingQty: 40,
    closingRate: 23.75,
    closingValue: 950,
  },
};

const DETAIL = {
  inTransactions: [
    { type: "Transfer In", date: "2026-02-03", reference: "ST-9", qty: 20, rate: 25, value: 500 },
    { type: "Adjustment +", date: "2026-02-20", reference: "ADJ-2", qty: 10, rate: 25, value: 250 },
  ],
  outTransactions: [],
};

function historyApi() {
  return {
    sources: [YARD.id, WAREHOUSE.id],
    api: (api: FakeApi) =>
      api
        .get("/api/locations/:loc/stock-items/:item/monthly-summary", HISTORY)
        .get("/api/locations/:loc/stock-items/:item/monthly-detail", DETAIL),
  };
}

function matrix(): HTMLElement {
  return screen.getByRole("table").parentElement as HTMLElement;
}

describe("Stock Transfer Order matrix keyboard", () => {
  it("moves the focus with the arrows and adds the focused cell with Space", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    await expandGroup(page, "Clothing");
    const grid = matrix();
    // First arrow lands on the first item (Jeans) at the first location (Yard).
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    expect(screen.getByTestId(`cell-item-${JEANS.id}-loc-${YARD.id}`).parentElement).toHaveAttribute(
      "data-focused",
      "true"
    );
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    fireEvent.keyDown(grid, { key: "ArrowUp" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "x" });
    expect(screen.getByTestId(`cell-item-${SHIRTS.id}-loc-${YARD.id}`).parentElement).toHaveAttribute(
      "data-focused",
      "true"
    );
    fireEvent.keyDown(grid, { key: " " });
    const dialog = await screen.findByRole("dialog", { name: "Add to Order" });
    expect(dialog).toHaveTextContent("Shirts");
    expect(dialog).toHaveTextContent("From: Yard");
    expect(dialog).toHaveTextContent("Available: 40 bale");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to Order" })).toBeNull());
  });

  it("tells the user a clicked cell has no stock when the location holds none", async () => {
    const page = openOrder({ sources: [YARD.id, WAREHOUSE.id] });
    await expandGroup(page, "Clothing");
    const grid = matrix();
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    // Jeans has nothing at the Warehouse: Space does nothing.
    fireEvent.keyDown(grid, { key: " " });
    expect(screen.queryByRole("dialog", { name: "Add to Order" })).toBeNull();
  });

  it("opens the focused cell's stock movement with Enter and drills into a month", async () => {
    const page = openOrder(historyApi());
    await expandGroup(page, "Clothing");
    const grid = matrix();
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "Enter" });

    const dialog = await screen.findByRole("dialog", { name: "Stock Movement — Shirts" });
    expect(within(dialog).getByText("Yard")).toBeInTheDocument();
    await within(dialog).findByText("February");
    const [call] = page.api.callsTo("GET", `/api/locations/${YARD.id}/stock-items/${SHIRTS.id}/monthly-summary`);
    const year = new Date().getFullYear();
    expect(call.query.get("startDate")).toBe(`${year}-01-01`);

    const february = within(dialog).getByText("February").closest("tr") as HTMLElement;
    const cells = within(february)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells).toEqual([
      "February",
      "10",
      "20.00",
      "$ 200",
      "30",
      "25.00",
      "$ 750",
      "—",
      "—",
      "—",
      "40",
      "23.75",
      "$ 950",
    ]);
    const total = within(dialog).getByText("Total").closest("tr") as HTMLElement;
    expect(within(total).getAllByRole("cell")[10]).toHaveTextContent("40");

    // Clicking an empty outward cell does nothing; the inward quantity opens the month's transactions.
    await page.user.click(within(february).getAllByRole("cell")[7]);
    expect(screen.queryByRole("dialog", { name: /Stock Out/ })).toBeNull();
    await page.user.click(within(february).getAllByRole("cell")[4]);
    const detail = await screen.findByRole("dialog", { name: new RegExp(`Stock In.*February ${year}`) });
    await within(detail).findByText("ST-9");
    const [detailCall] = page.api.callsTo("GET", /monthly-detail$/);
    expect(detailCall.query.get("month")).toBe("2");
    expect(detailCall.query.get("year")).toBe(String(year));
    const footer = within(detail)
      .getByText(/2 transactions/)
      .closest("tr") as HTMLElement;
    expect(footer).toHaveTextContent("2 transactions · Avg rate: 25.00");
    expect(footer).toHaveTextContent("30");
    expect(footer).toHaveTextContent("$ 750");
    await page.user.click(within(detail).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Stock In/ })).toBeNull());

    await page.user.click(screen.getByTestId("button-history-open-full"));
    expect(page.path()).toBe(`/locations/${YARD.id}/stock-items/${SHIRTS.id}/history`);
  });

  it("shows a month's sales at their selling rate", async () => {
    const outHistory = {
      monthlyData: [
        { ...zeroMonth(3, "March"), openingQty: 9, outwardQty: 4, outwardRate: 20, outwardValue: 80, closingQty: 5 },
      ],
    };
    const outDetail = {
      inTransactions: [],
      outTransactions: [
        {
          type: "Sale",
          date: "2026-03-04",
          reference: "INV-1",
          qty: 3,
          rate: 20,
          value: 60,
          sellingRate: 35,
          sellingValue: 105,
        },
        { type: "Transfer Out", date: "2026-03-09", reference: "ST-4", qty: 1, rate: 20, value: 20 },
      ],
    };
    const page = openOrder({
      sources: [YARD.id],
      api: (api) =>
        api
          .get("/api/locations/:loc/stock-items/:item/monthly-summary", outHistory)
          .get("/api/locations/:loc/stock-items/:item/monthly-detail", outDetail),
    });
    await expandGroup(page, "Clothing");
    fireEvent.keyDown(matrix(), { key: "ArrowDown" });
    fireEvent.keyDown(matrix(), { key: "Enter" });
    const dialog = await screen.findByRole("dialog", { name: "Stock Movement — Jeans" });
    const march = (await within(dialog).findByText("March")).closest("tr") as HTMLElement;
    await page.user.click(within(march).getAllByRole("cell")[7]);
    const detail = await screen.findByRole("dialog", { name: /Stock Out.*March/ });
    const sale = (await within(detail).findByText("Sale")).closest("tr") as HTMLElement;
    // Outgoing rows have no reference column; a sale shows what it sold for.
    expect(
      within(sale)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Sale", "2026-03-04", "3", "35.00", "$ 105"]);
    const footer = within(detail)
      .getByText(/2 transactions/)
      .closest("tr") as HTMLElement;
    expect(footer).toHaveTextContent("Avg rate: 31.25");
    expect(footer).toHaveTextContent("$ 125");
    fireEvent.keyDown(detail, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Stock Out/ })).toBeNull());
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Stock Movement — Jeans" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Stock Movement/ })).toBeNull());
  });

  it("says when the cell had no movement in the period", async () => {
    const page = openOrder({
      sources: [YARD.id],
      api: (api) =>
        api.get("/api/locations/:loc/stock-items/:item/monthly-summary", { monthlyData: [zeroMonth(1, "January")] }),
    });
    await expandGroup(page, "Clothing");
    const grid = matrix();
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "Enter" });
    const dialog = await screen.findByRole("dialog", { name: "Stock Movement — Jeans" });
    expect(await within(dialog).findByText("No stock movement for this period")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-history-close"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Stock Movement/ })).toBeNull());
    expect(page.writes()).toEqual([]);
  });
});
