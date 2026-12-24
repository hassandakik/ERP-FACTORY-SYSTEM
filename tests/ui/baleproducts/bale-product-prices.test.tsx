/** Selling prices edited in the list: keyboard flow, validation, refusals and retry. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { fill } from "../pageControls";
import { respond } from "../pageHarness";
import { PRODUCTS, openProducts } from "./baleProductsPage";

const cell = (id: number) => `price-${id}-sellingPrice`;
const input = (id: number) => `input-price-${id}-sellingPrice`;

describe("editing prices in the list", () => {
  it("saves on Enter and moves to the next product", async () => {
    const page = await openProducts({ api: (api) => api.patch(`${PRODUCTS}/1`, { id: 1, sellingPrice: "21.50" }) });
    await page.user.click(screen.getByTestId(cell(1)));
    await page.user.clear(screen.getByTestId(input(1)));
    await page.user.type(screen.getByTestId(input(1)), "21.5{Enter}");
    expect(await screen.findByTestId(input(2))).toHaveFocus();
    await waitFor(() => expect(screen.getByTestId(cell(1))).toHaveTextContent("21.5"));
    expect(page.sent("PATCH", `${PRODUCTS}/1`)).toEqual([expect.objectContaining({ sellingPrice: "21.50" })]);
    await page.user.keyboard("{Enter}");
    expect(screen.queryByTestId(input(2))).toBeNull();
    expect(page.writes()).toHaveLength(1);
  });

  it("drops the change on Escape", async () => {
    const page = await openProducts();
    await page.user.click(screen.getByTestId(cell(1)));
    await page.user.type(screen.getByTestId(input(1)), "99{Escape}");
    await waitFor(() => expect(screen.getByTestId(cell(1))).toHaveFocus());
    expect(screen.getByTestId(cell(1))).toHaveTextContent("20");
    expect(page.writes()).toEqual([]);
  });

  it("refuses a price that is not an amount", async () => {
    const page = await openProducts();
    await page.user.click(screen.getByTestId(cell(1)));
    fill(input(1), "12.345");
    fireEvent.keyDown(screen.getByTestId(input(1)), { key: "Enter" });
    expect(await screen.findByText("Invalid price")).toBeInTheDocument();
    expect(screen.getByTestId(input(1))).toHaveFocus();
    expect(page.writes()).toEqual([]);
  });

  it("marks a price that was not saved and sends it again when clicked", async () => {
    let calls = 0;
    const page = await openProducts({
      api: (api) =>
        api.patch(`${PRODUCTS}/1`, () =>
          calls++ === 0 ? respond(409, { message: "Catalog is locked" }) : { id: 1, sellingPrice: "30.00" }
        ),
    });
    await page.user.click(screen.getByTestId(cell(1)));
    fill(input(1), "30");
    await page.user.click(screen.getByTestId(cell(2)));
    expect(await screen.findByText("Price not saved: Shirts")).toBeInTheDocument();
    expect(screen.getByTestId(cell(1))).toHaveTextContent("20 !");
    await page.user.click(screen.getByTestId(cell(1)));
    expect(screen.getByTestId(input(1))).toHaveValue("30.00");
    fireEvent.keyDown(screen.getByTestId(input(1)), { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByTestId(cell(1))).toHaveTextContent(/^30$/));
    expect(page.sent("PATCH", `${PRODUCTS}/1`)).toHaveLength(2);
  });

  it("shows prices without editing to a viewer", async () => {
    await openProducts({ role: "View Only" });
    expect(screen.queryByTestId(cell(1))).toBeNull();
  });
});
