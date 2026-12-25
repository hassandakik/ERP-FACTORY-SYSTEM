/**
 * Adjusting a pending transfer (TransferOrderDetail / EditableTransferDetail)
 * and viewing any transfer (ViewTransferDialog): quantities, new totals,
 * revision history, and the revision sent for admin review.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../pageHarness";
import { DEPOT, KIOSK, openTransferOrders, transferDetail } from "./posTransferFixtures";

const revision = {
  id: 8,
  revisionNumber: 1,
  status: "pending" as const,
  note: "Short delivery",
  optional: true,
  createdAt: "2026-11-30T09:15:00Z",
  items: [
    {
      stockItemId: 11,
      stockItemName: "Rice 25kg",
      sourceLocationName: DEPOT.name,
      originalQuantity: "10",
      delta: "-2",
      newQuantity: "8",
    },
    {
      stockItemId: 12,
      stockItemName: "Sugar 50kg",
      sourceLocationName: DEPOT.name,
      originalQuantity: "4.5",
      delta: "0",
      newQuantity: "4.5",
    },
  ],
};

async function openAdjust(options: Parameters<typeof openTransferOrders>[0] = {}) {
  const page = openTransferOrders(options);
  await page.user.click(await screen.findByTestId("button-edit-501"));
  return page;
}

function row(id: number) {
  return screen.getByTestId(`row-item-${id}`);
}

async function addExtra(page: RenderedPage, search: string) {
  await page.user.type(screen.getByRole("textbox", { name: "Add item by searching" }), search);
  await page.user.keyboard("{Enter}");
}

describe("Adjusting a transfer order", () => {
  it("shows a loading state, then the order lines with their quantities", async () => {
    let release: (value: unknown) => void = () => undefined;
    const page = openTransferOrders({
      api: (api) =>
        api.get(
          "/api/pos-transfer-detail",
          () => new Promise<object>((resolve) => (release = resolve as (value: unknown) => void))
        ),
    });
    await page.user.click(await screen.findByTestId("button-edit-501"));
    expect(screen.queryByTestId("button-save-revision")).toBeNull();
    release(transferDetail());
    expect(await screen.findByTestId("row-item-1")).toHaveTextContent("Rice 25kg");
    expect(row(2)).toHaveTextContent("4.5");
    expect(screen.getByText("2 items total")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-revision")).toBeDisabled();
    expect(page.api.callsTo("GET", "/api/pos-transfer-detail")[0].query.get("voucherId")).toBe("501");
  });

  it("explains when the order cannot load and returns to the list", async () => {
    const page = await openAdjust({ api: (api) => api.get("/api/pos-transfer-detail", respond(500, "boom")) });
    expect(await screen.findByText("Failed to load order.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByTestId("row-transfer-501")).toBeInTheDocument();
  });

  it("computes each new quantity from the original plus the adjustment", async () => {
    const page = await openAdjust();
    await page.user.type(await screen.findByRole("textbox", { name: "Adjustment for Rice 25kg" }), "-3");
    await page.user.type(screen.getByRole("textbox", { name: "Adjustment for Sugar 50kg" }), "1.25");
    expect(within(row(1)).getByText("7")).toBeInTheDocument();
    expect(within(row(2)).getByText("5.75")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("sends only changed and added lines as a revision", async () => {
    const page = await openAdjust({
      api: (api) => api.post("/api/stock-transfers/:id/revisions", respond(201, { id: 9 })),
    });
    await page.user.type(await screen.findByRole("textbox", { name: "Adjustment for Rice 25kg" }), "-2");
    await addExtra(page, "oil");
    await page.user.type(await screen.findByRole("textbox", { name: "Quantity for Cooking Oil" }), "3");
    expect(screen.getByText("3 items total")).toBeInTheDocument();
    await page.user.type(screen.getByRole("textbox", { name: "Revision notes" }), "Short delivery");
    await page.user.click(screen.getByTestId("button-save-revision"));

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers/51/revisions")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers/51/revisions")[0]).toEqual({
      note: "Short delivery",
      optional: true,
      items: [
        {
          stockItemId: 11,
          stockItemName: "Rice 25kg",
          sourceLocationId: DEPOT.id,
          sourceLocationName: DEPOT.name,
          originalQuantity: "10",
          delta: "-2",
          newQuantity: "8",
        },
        {
          stockItemId: 13,
          stockItemName: "Cooking Oil",
          sourceLocationId: DEPOT.id,
          sourceLocationName: DEPOT.name,
          originalQuantity: "0",
          delta: "3",
          newQuantity: "3",
        },
      ],
    });
    expect(await screen.findByText("Revision saved")).toBeInTheDocument();
    expect(await screen.findByTestId("row-transfer-501")).toBeInTheDocument();
  });

  it("does not save a revision whose adjustments cancel out", async () => {
    const page = await openAdjust();
    const rice = await screen.findByRole("textbox", { name: "Adjustment for Rice 25kg" });
    await page.user.type(rice, "-");
    expect(screen.getByTestId("button-save-revision")).toBeDisabled();
    await addExtra(page, "oil");
    await page.user.click(screen.getByTestId("button-remove-extra-13"));
    expect(screen.queryByRole("textbox", { name: "Quantity for Cooking Oil" })).toBeNull();
    expect(screen.getByTestId("button-save-revision")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-save-revision"));
    expect(page.writes()).toEqual([]);
  });

  it("only adds a new item, never takes one off", async () => {
    const page = await openAdjust();
    await screen.findByTestId("row-item-1");
    await addExtra(page, "oil");
    const oil = await screen.findByRole("textbox", { name: "Quantity for Cooking Oil" });
    await page.user.type(oil, "-3");
    expect(oil).toHaveValue("3");
    await page.user.clear(oil);
    expect(screen.getByTestId("button-save-revision")).toBeDisabled();
  });

  it("reports a refused revision and stays on the order", async () => {
    const page = await openAdjust({
      api: (api) =>
        api.post("/api/stock-transfers/:id/revisions", respond(403, { message: "Transfer already applied" })),
    });
    await page.user.type(await screen.findByRole("textbox", { name: "Adjustment for Rice 25kg" }), "1");
    await page.user.click(screen.getByTestId("button-save-revision"));
    expect(await screen.findByText("Transfer already applied")).toBeInTheDocument();
    expect(screen.getByTestId("row-item-1")).toBeInTheDocument();
  });

  it("restores a pending revision's adjustments and shows its history", async () => {
    await openAdjust({ api: (api) => api.get("/api/pos-transfer-detail", transferDetail({ revisions: [revision] })) });
    expect(await screen.findByRole("textbox", { name: "Adjustment for Rice 25kg" })).toHaveValue("-2");
    expect(within(row(1)).getByText("8")).toBeInTheDocument();
    const card = screen.getByTestId("card-revision-8");
    expect(within(card).getByTestId("badge-pending-8")).toHaveTextContent("Pending Admin Review");
    // Unchanged lines are left out of the history.
    expect(within(card).getByTestId("text-rev-item-8-0")).toHaveTextContent(/Rice 25kg\s*10\s*8\s*-2/);
    expect(within(card).queryByText("Sugar 50kg")).toBeNull();
  });
});

describe("Viewing a transfer order", () => {
  it("lists the lines, their total and the revision history", async () => {
    const page = openTransferOrders({
      api: (api) =>
        api.get(
          "/api/pos-transfer-detail",
          transferDetail({ inventoryApplied: true, revisions: [{ ...revision, optional: false, status: "approved" }] })
        ),
    });
    await page.user.click(await screen.findByTestId("button-view-502"));
    const dialog = await screen.findByRole("dialog", { name: /ST-501/ });
    expect(within(dialog).getByText(`${DEPOT.name} → ${KIOSK.name}`, { exact: false })).toBeInTheDocument();
    const total = within(dialog).getByRole("row", { name: /Total/ });
    expect(total).toHaveTextContent("14.5");
    expect(within(dialog).getByText("Approved")).toBeInTheDocument();
    expect(within(dialog).getByText("Short delivery")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/pos-transfer-detail")[0].query.get("voucherId")).toBe("502");
  });

  it("filters the complete view-only item table without changing its posted total", async () => {
    const page = openTransferOrders();
    await page.user.click(await screen.findByTestId("button-view-501"));
    const dialog = await screen.findByRole("dialog", { name: /ST-501/ });
    expect(within(dialog).getByTestId("pos-transfer-detail-items-mobile-item")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("pos-transfer-detail-items-desktop-item"));
    const picker = await screen.findByRole("dialog", { name: "Item column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "Sugar 50kg" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(within(dialog).queryByText("Rice 25kg")).toBeNull();
    expect(within(dialog).getByText("Sugar 50kg")).toBeInTheDocument();
    expect(within(dialog).getByRole("row", { name: /Total/ })).toHaveTextContent("14.5");
  });

  it("shows a rejected revision with its reason", async () => {
    const page = openTransferOrders({
      api: (api) =>
        api.get(
          "/api/pos-transfer-detail",
          transferDetail({ revisions: [{ ...revision, status: "rejected", rejectionReason: "Counted wrong" }] })
        ),
    });
    await page.user.click(await screen.findByTestId("button-view-501"));
    const dialog = await screen.findByRole("dialog", { name: /ST-501/ });
    expect(await within(dialog).findByText("Rejected")).toBeInTheDocument();
    expect(within(dialog).getByText("Reason: Counted wrong")).toBeInTheDocument();
  });

  it("says when the order cannot be loaded", async () => {
    const page = openTransferOrders({ api: (api) => api.get("/api/pos-transfer-detail", respond(404, "missing")) });
    await page.user.click(await screen.findByTestId("button-view-501"));
    const dialog = await screen.findByRole("dialog", { name: "Transfer Order" });
    expect(await within(dialog).findByText("Failed to load order.")).toBeInTheDocument();
  });
});
