/**
 * Keyboard and item-panel use of the transfer adjustment grid: moving between the
 * quantity cells, picking and removing extra items, and restoring items that a
 * pending revision already added.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { DEPOT, openTransferOrders, transferDetail } from "./posTransferFixtures";

async function openGrid(detail = transferDetail()) {
  const page = openTransferOrders({ api: (api) => api.get("/api/pos-transfer-detail", detail) });
  await page.user.click(await screen.findByTestId("button-edit-501"));
  await screen.findByTestId("row-item-1");
  return page;
}

const adjustment = (item: string) => screen.getByRole("textbox", { name: `Adjustment for ${item}` });
const searchBar = () => screen.getByRole("textbox", { name: "Add item by searching" });

describe("Transfer adjustment grid", () => {
  it("walks the quantity cells with Enter, Tab and the arrows, ending in the item search", async () => {
    const page = await openGrid();
    await page.user.click(adjustment("Rice 25kg"));
    await page.user.keyboard("2{Enter}");
    expect(adjustment("Sugar 50kg")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(adjustment("Rice 25kg")).toHaveFocus();
    await page.user.keyboard("{Tab}");
    expect(adjustment("Sugar 50kg")).toHaveFocus();
    await page.user.keyboard("{Shift>}{Tab}{/Shift}{ArrowUp}");
    expect(adjustment("Rice 25kg")).toHaveFocus();
    await page.user.keyboard("{ArrowDown}{ArrowDown}");
    expect(searchBar()).toHaveFocus();
    expect(adjustment("Rice 25kg")).toHaveValue("2");
  });

  it("tidies a half-typed or zero adjustment on leaving the cell", async () => {
    const page = await openGrid();
    await page.user.type(adjustment("Rice 25kg"), "-");
    await page.user.type(adjustment("Sugar 50kg"), "+1.50");
    expect(adjustment("Rice 25kg")).toHaveValue("");
    await page.user.click(adjustment("Rice 25kg"));
    expect(adjustment("Sugar 50kg")).toHaveValue("1.5");
    await page.user.type(adjustment("Rice 25kg"), "0{Enter}");
    expect(adjustment("Rice 25kg")).toHaveValue("");
  });

  it("picks the arrowed item from the search and moves to its quantity", async () => {
    const page = await openGrid();
    await page.user.click(screen.getByTestId("button-item-name-1"));
    await waitFor(() => expect(searchBar()).toHaveFocus());
    // Rice and Sugar are already on the order, so only Cooking Oil and Salt are offered.
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}{Enter}");
    const salt = await screen.findByRole("textbox", { name: "Quantity for Salt 1kg" });
    await waitFor(() => expect(salt).toHaveFocus());
    await page.user.keyboard("4");
    expect(within(screen.getByTestId("row-extra-14")).getByText("4")).toBeInTheDocument();
    await page.user.keyboard("{ArrowUp}");
    expect(adjustment("Sugar 50kg")).toHaveFocus();
    await page.user.click(screen.getByTestId("button-remove-extra-mobile-14"));
    expect(screen.queryByTestId("row-extra-14")).toBeNull();
  });

  it("adds nothing when the search matches nothing, and clears the search", async () => {
    const page = await openGrid();
    await page.user.type(searchBar(), "zzz{Enter}");
    expect(screen.getByText("2 items total")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear item search" }));
    expect(searchBar()).toHaveValue("");
    expect(searchBar()).toHaveFocus();
  });

  it.each([
    ["Escape", "{Escape}"],
    ["Tab", "{Tab}"],
  ])("closes the item panel with %s", async (_name, keys) => {
    const page = await openGrid();
    await page.user.type(searchBar(), "oil");
    expect(await screen.findByRole("button", { name: "Close item panel" })).toBeInTheDocument();
    await page.user.keyboard(keys);
    expect(screen.queryByRole("button", { name: "Close item panel" })).toBeNull();
    // Escape closes the panel only; it does not leave the order.
    expect(screen.getByTestId("row-item-1")).toBeInTheDocument();
  });

  it("closes the item panel from its backdrop", async () => {
    const page = await openGrid();
    await page.user.type(searchBar(), "oil");
    await page.user.click(await screen.findByRole("button", { name: "Close item panel" }));
    expect(screen.queryByRole("button", { name: "Close item panel" })).toBeNull();
  });

  it("restores the items a pending revision added, without the ones it dropped", async () => {
    const added = (stockItemId: number, stockItemName: string, newQuantity: string) => ({
      stockItemId,
      stockItemName,
      sourceLocationName: DEPOT.name,
      originalQuantity: "0",
      delta: newQuantity,
      newQuantity,
    });
    await openGrid(
      transferDetail({
        revisions: [
          {
            id: 9,
            revisionNumber: 1,
            status: "pending",
            optional: true,
            createdAt: "2026-06-14T09:15:00Z",
            items: [added(13, "Cooking Oil", "3.000"), added(14, "Salt 1kg", "0")],
          },
        ],
      })
    );
    expect(screen.getByRole("textbox", { name: "Quantity for Cooking Oil" })).toHaveValue("3");
    expect(screen.queryByTestId("row-extra-14")).toBeNull();
    expect(adjustment("Rice 25kg")).toHaveValue("");
    expect(screen.getByTestId("button-save-revision")).toBeEnabled();
  });

  it("refuses a line that adds and takes away nothing", async () => {
    const page = await openGrid();
    await page.user.type(adjustment("Rice 25kg"), "0");
    expect(screen.getByTestId("button-save-revision")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });
});
