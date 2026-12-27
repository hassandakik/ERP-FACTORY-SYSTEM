import { defined } from "@shared/defined";
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../fakeApi";
import { MATRIX, matrixRows, openMatrix } from "./monthlyProductionFixtures";

const HEADER = ["Oct 2026", "Nov 2026"];

describe("Monthly production matrix", () => {
  it("shows bales per item and month in the shared row order with month and overall totals", async () => {
    openMatrix();
    await screen.findByTestId("move-matrix-item-2");
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Item / article code",
      ...HEADER,
      "Total",
    ]);
    expect(matrixRows()).toEqual([
      ["Winter Coats", "1,200", "0", "1,200"],
      ["Summer Mix A", "40", "25", "65"],
      ["Cotton Wipers", "0", "5", "5"],
      ["Total produced (bales)", "1,240", "30", "1,270"],
    ]);
    expect(screen.getByText("3 items · 2 months · counts from stock-entry production")).toBeInTheDocument();
    expect(screen.getByText("#3 · WIP-1 · Wipers")).toBeInTheDocument();
  });

  it("opens the worker breakdown for one month or for every selected month", async () => {
    const page = openMatrix();
    await page.user.click(
      await screen.findByRole("button", { name: "View workers who produced 40 bales of Summer Mix A in Oct 2026" })
    );
    expect(page.path()).toBe("/factory/monthly-production-matrix/1/workers?months=2026-10");
    page.unmount();

    const again = openMatrix();
    await again.user.click(await screen.findByTestId("matrix-total-drilldown-1"));
    expect(again.path()).toBe("/factory/monthly-production-matrix/1/workers?months=2026-10%2C2026-11");
  });

  it("narrows the rows and totals by search and by category", async () => {
    const page = openMatrix();
    await screen.findByTestId("move-matrix-item-2");
    await page.user.type(screen.getByRole("searchbox", { name: "Search production items" }), "sum");
    expect(matrixRows()).toEqual([
      ["Summer Mix A", "40", "25", "65"],
      ["Total produced (bales)", "40", "25", "65"],
    ]);
    // Reordering is switched off while a filter is active.
    expect(screen.getByRole("button", { name: "Move up: Summer Mix A" })).toBeDisabled();
    await page.user.clear(screen.getByRole("searchbox", { name: "Search production items" }));

    await page.user.click(screen.getByTestId("monthly-production-category-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Wipers" }));
    await page.user.click(screen.getByRole("menuitem", { name: "Winter" }));
    await page.user.click(screen.getByRole("menuitem", { name: "Wipers" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("monthly-production-category-filter")).toHaveTextContent("Winter");
    expect(matrixRows()).toEqual([
      ["Winter Coats", "1,200", "0", "1,200"],
      ["Total produced (bales)", "1,200", "0", "1,200"],
    ]);

    await page.user.type(screen.getByRole("searchbox", { name: "Search production items" }), "zzz");
    expect(screen.getByText("No matching products")).toBeInTheDocument();
  });

  it("filters complete month counts without changing totals or writing the shared order", async () => {
    const page = openMatrix();
    await page.user.click(await screen.findByTestId("monthly-production-matrix-desktop-2026-10"));
    const picker = await screen.findByRole("dialog", { name: "Oct 2026 column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "40" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(matrixRows()).toEqual([
      ["Summer Mix A", "40", "25", "65"],
      ["Total produced (bales)", "1,240", "30", "1,270"],
    ]);
    expect(screen.queryByTestId("move-matrix-item-1")).not.toBeInTheDocument();
    expect(document.querySelector("tbody tr")?.getAttribute("draggable")).toBe("false");
    expect(page.writes()).toEqual([]);
    await page.user.click(
      within(screen.getByTestId("monthly-production-matrix-filtered")).getByRole("button", {
        name: "Clear column filters",
      })
    );
    expect(matrixRows().map((row) => row[0])).toEqual([
      "Winter Coats",
      "Summer Mix A",
      "Cotton Wipers",
      "Total produced (bales)",
    ]);
    expect(screen.getByTestId("move-matrix-item-1")).toBeInTheDocument();
  });

  it("adds and removes month columns", async () => {
    const page = openMatrix();
    await screen.findByTestId("move-matrix-item-2");
    const month = screen.getByLabelText("Choose production month");
    await page.user.clear(month);
    await page.user.type(month, "2026-09");
    await page.user.click(screen.getByRole("button", { name: "Add month" }));
    expect(matrixRows()[1]).toEqual(["Summer Mix A", "0", "40", "25", "65"]);

    await page.user.click(screen.getByRole("button", { name: /^Oct 2026/ }));
    await page.user.click(screen.getByRole("button", { name: /^Nov 2026/ }));
    await page.user.click(screen.getByRole("button", { name: /^Sep 2026/ }));
    expect(screen.getByText("Add a month to display its column.")).toBeInTheDocument();
    expect(screen.getByTestId("export-monthly-production-csv")).toBeDisabled();
    expect(matrixRows().at(-1)).toEqual(["Total produced (bales)", "0"]);
  });

  it("saves the shared order when an item moves down", async () => {
    const page = openMatrix({
      api: (api) => api.put("/api/factory/monthly-production-matrix/order", { ok: true }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Move down: Winter Coats" }));
    expect(await screen.findByText("Item order saved")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "PUT", path: "/api/factory/monthly-production-matrix/order", body: { productIds: [1, 2, 3] } },
    ]);
    expect(matrixRows().map((row) => row[0])).toEqual([
      "Summer Mix A",
      "Winter Coats",
      "Cotton Wipers",
      "Total produced (bales)",
    ]);
  });

  it("restores the previous order when saving fails", async () => {
    const page = openMatrix({
      api: (api) => api.put("/api/factory/monthly-production-matrix/order", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Move up: Cotton Wipers" }));
    expect(await screen.findByText("The previous order was restored.")).toBeInTheDocument();
    expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")).toEqual([{ productIds: [2, 3, 1] }]);
    expect(
      matrixRows()
        .map((row) => row[0])
        .slice(0, 3)
    ).toEqual(["Winter Coats", "Summer Mix A", "Cotton Wipers"]);
  });

  it("moves an item to a typed row number from the move dialog", async () => {
    const page = openMatrix({
      api: (api) => api.put("/api/factory/monthly-production-matrix/order", { ok: true }),
    });
    await page.user.click(await screen.findByTestId("move-matrix-item-2"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Current row: 1 / 3.");
    const row = within(dialog).getByLabelText("Destination row number (1–3)");
    await page.user.clear(row);
    await page.user.type(row, "4");
    expect(within(dialog).getByTestId("monthly-matrix-move-row")).toBeDisabled();
    expect(page.writes()).toEqual([]);
    await page.user.clear(row);
    await page.user.type(row, "3");
    await page.user.click(within(dialog).getByTestId("monthly-matrix-move-row"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")).toEqual([{ productIds: [1, 3, 2] }]);
  });

  it("places an item above a searched destination", async () => {
    const page = openMatrix({
      api: (api) => api.put("/api/factory/monthly-production-matrix/order", { ok: true }),
    });
    await page.user.click(await screen.findByTestId("move-matrix-item-3"));
    const dialog = await screen.findByRole("dialog");
    await page.user.type(within(dialog).getByTestId("monthly-matrix-destination-search"), "nothing");
    expect(within(dialog).getByText("No matching destination items")).toBeInTheDocument();
    await page.user.clear(within(dialog).getByTestId("monthly-matrix-destination-search"));
    await page.user.type(within(dialog).getByTestId("monthly-matrix-destination-search"), "win");
    await page.user.click(within(dialog).getByRole("button", { name: /Winter Coats/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Place above" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")).toEqual([{ productIds: [3, 2, 1] }]);

    await page.user.click(screen.getByTestId("move-matrix-item-2"));
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Move to bottom" }));
    await waitFor(() => expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")).toHaveLength(2));
    expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")[1]).toEqual({ productIds: [3, 1, 2] });
  });

  it("shows the order to read-only users without any move controls", async () => {
    const page = openMatrix({ role: "View Only" });
    expect(await screen.findByText("Winter Coats")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move/ })).not.toBeInTheDocument();
    expect(document.querySelector("tbody tr")?.getAttribute("draggable")).toBe("false");
    expect(page.writes()).toEqual([]);
  });

  it("saves the shared order when an item is dragged onto another row", async () => {
    const page = openMatrix({
      api: (api) => api.put("/api/factory/monthly-production-matrix/order", { ok: true }),
    });
    const row = (name: string) => defined(screen.getByText(name).closest("tr"), "getByText(name).closest('tr')");
    await screen.findByText("Winter Coats");
    const dataTransfer = { effectAllowed: "" };
    fireEvent.dragStart(row("Winter Coats"), { dataTransfer });
    expect(dataTransfer.effectAllowed).toBe("move");
    fireEvent.dragOver(row("Cotton Wipers"));
    fireEvent.drop(row("Cotton Wipers"));
    fireEvent.dragEnd(row("Winter Coats"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")).toEqual([{ productIds: [1, 3, 2] }])
    );
  });

  it("ignores drags from read-only users", async () => {
    const page = openMatrix({ role: "View Only" });
    const row = (name: string) => defined(screen.getByText(name).closest("tr"), "getByText(name).closest('tr')");
    await screen.findByText("Winter Coats");
    expect(fireEvent.dragStart(row("Winter Coats"), { dataTransfer: { effectAllowed: "" } })).toBe(false);
    expect(fireEvent.dragOver(row("Cotton Wipers"))).toBe(true);
    fireEvent.drop(row("Cotton Wipers"));
    expect(page.writes()).toEqual([]);
  });

  it("offers a retry when the matrix cannot load", async () => {
    const page = openMatrix({ matrix: respond(500, { message: "down" }) });
    expect(await screen.findByText(/Could not load monthly production\./)).toBeInTheDocument();
    page.api.get("/api/factory/monthly-production-matrix", MATRIX);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Winter Coats")).toBeInTheDocument();
  });

  it("shows an empty matrix when nothing was produced", async () => {
    openMatrix({ matrix: { products: [], monthly: [], rowOrder: [] } });
    expect(await screen.findByText("No matching products")).toBeInTheDocument();
    expect(matrixRows().at(-1)).toEqual(["Total produced (bales)", "0", "0", "0"]);
  });
});
