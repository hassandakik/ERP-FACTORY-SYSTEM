import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { MATRIX, matrixRows, openMatrix } from "./monthlyProductionFixtures";
import { openOverview } from "./productionOverviewFixtures";

const bodyRow = (name: string) => screen.getByText(name, { selector: ".font-medium" }).closest("tr") as HTMLElement;

describe("Monthly production matrix views", () => {
  it("saves the order after a row is dragged onto another row", async () => {
    const page = openMatrix({
      api: (api) => api.put("/api/factory/monthly-production-matrix/order", { ok: true }),
    });
    await screen.findByTestId("move-matrix-item-3");
    const source = bodyRow("Cotton Wipers");
    expect(source).toHaveAttribute("draggable", "true");
    fireEvent.dragStart(source, { dataTransfer: { effectAllowed: "" } });
    fireEvent.dragOver(bodyRow("Winter Coats"));
    fireEvent.drop(bodyRow("Winter Coats"));
    fireEvent.dragEnd(source);
    expect(await screen.findByText("Item order saved")).toBeInTheDocument();
    expect(page.sent("PUT", "/api/factory/monthly-production-matrix/order")).toEqual([{ productIds: [3, 2, 1] }]);
  });

  it("shows every month from the first production month and clears category filters", async () => {
    // "All months" runs from the first production month (Oct 2026) to the current one.
    vi.setSystemTime(new Date(2026, 11, 6, 12));
    const page = openMatrix();
    await screen.findByTestId("move-matrix-item-3");
    await page.user.click(screen.getByRole("button", { name: "All months" }));
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers.slice(0, 3)).toEqual(["Item / article code", "Oct 2026", "Nov 2026"]);
    expect(matrixRows().at(-1)?.slice(0, 3)).toEqual(["Total produced (bales)", "1,240", "30"]);

    await page.user.click(screen.getByTestId("monthly-production-category-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Summer" }));
    expect(matrixRows()).toHaveLength(2);
    await page.user.click(screen.getByRole("menuitem", { name: "All categories" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("monthly-production-category-filter")).toHaveTextContent("All categories");
    expect(matrixRows()).toHaveLength(4);

    await page.user.click(screen.getByRole("button", { name: "Specific months" }));
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
  });

  it("preloads the matrix when the Overview tab is hovered and shows it without its own title", async () => {
    const page = openOverview({
      api: (api) => api.get("/api/factory/monthly-production-matrix", MATRIX),
    });
    const tab = await screen.findByTestId("tab-monthly-production");
    expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix")).toEqual([]);
    await page.user.hover(tab);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix")).toHaveLength(1));
    await page.user.click(tab);
    expect(await screen.findByTestId("factory-monthly-production-matrix")).toBeInTheDocument();
    expect(await screen.findByText("Winter Coats")).toBeInTheDocument();
    expect(screen.queryByText("Produced bales by item and month · shared item order")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/factory/monthly-production-matrix")).toHaveLength(1);
  });
});
