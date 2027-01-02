/** What can be done to a container from its page: selling, reversing, deleting. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { choose, fill } from "../pageControls";
import { respond } from "../pageHarness";
import { CONTAINER, container, openContainer, pick, receivedTrade } from "./erpContainer";

const confirmDelete = async (page: Awaited<ReturnType<typeof openContainer>>) =>
  page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));

describe("selling a container", () => {
  it("records the cost, the commission and their total", async () => {
    const page = await openContainer((api) =>
      api.post("/api/container-sales", respond(400, { message: "Container already sold" }))
    );
    await pick(page, "Actions", "Sell Container");
    const dialog = within(await screen.findByRole("dialog", { name: "Sell Container" }));
    await page.user.click(dialog.getByRole("button", { name: "Record Sale" }));
    expect(await dialog.findByText("Customer is required")).toBeInTheDocument();
    await fill(dialog.getByRole("textbox", { name: "Commission" }), "-1");
    await page.user.click(dialog.getByRole("button", { name: "Record Sale" }));
    expect(await dialog.findByText("Commission must be non-negative")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await choose(page, dialog.getByRole("combobox", { name: "Customer" }), "Kasama Traders");
    fireEvent.change(dialog.getByLabelText("Sale Date"), { target: { value: "2026-08-05" } });
    await fill(dialog.getByRole("textbox", { name: "Commission" }), "12.50");
    await page.user.click(dialog.getByRole("button", { name: "Record Sale" }));
    expect(await screen.findByText("Container already sold")).toBeInTheDocument();
    page.api.post("/api/container-sales", respond(201, { id: 1 }));
    await page.user.click(dialog.getByRole("button", { name: "Record Sale" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Sell Container" })).toBeNull());
    expect(page.sent("POST", "/api/container-sales").at(-1)).toEqual({
      containerId: 42,
      customerId: 3,
      saleDate: "2026-08-05",
      containerCost: "130.00",
      commission: "12.50",
      totalAmount: "142.50",
    });
  });

  it("records the cost shown on the page when the container's saved total is out of date", async () => {
    const page = await openContainer((api) => {
      api.get(CONTAINER, container({ grandTotal: "99" }));
      api.post("/api/container-sales", respond(201, { id: 1 }));
    });
    await pick(page, "Actions", "Sell Container");
    const dialog = within(await screen.findByRole("dialog", { name: "Sell Container" }));
    expect(dialog.getByText("Container Cost").parentElement).toHaveTextContent("130");
    await choose(page, dialog.getByRole("combobox", { name: "Customer" }), "Kasama Traders");
    await page.user.click(dialog.getByRole("button", { name: "Record Sale" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/container-sales")).toEqual([
        expect.objectContaining({ containerCost: "130.00", totalAmount: "130.00" }),
      ])
    );
  });

  it("sells a linked container for its received cost with local charges, naming the receipt", async () => {
    const page = await openContainer((api) =>
      api.get(CONTAINER, container({ status: "OFFLOADED" }, { linkedTrade: receivedTrade }))
    );
    expect(screen.getByText("Local offload charges").parentElement).toHaveTextContent("9.95");
    expect(screen.getByText("Received inventory cost").parentElement).toHaveTextContent("140.05");
    expect(screen.queryByTestId("button-delete-container")).toBeNull();
    await pick(page, "Actions", "Sell Container");
    const dialog = within(await screen.findByRole("dialog", { name: "Sell Container" }));
    await choose(page, dialog.getByRole("combobox", { name: "Customer" }), "Kasama Traders");
    await fill(dialog.getByRole("textbox", { name: "Commission" }), "0.05");
    fireEvent.change(dialog.getByLabelText("Sale Date"), { target: { value: "2026-08-12" } });
    await page.user.click(dialog.getByRole("button", { name: "Record Sale" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/container-sales")).toEqual([
        {
          containerId: 42,
          customerId: 3,
          saleDate: "2026-08-12",
          containerCost: "140.05",
          commission: "0.05",
          totalAmount: "140.10",
          currency: "USD",
          linkedTrade: { tradeId: 5, expectedVersion: 3, receiptId: 6 },
        },
      ])
    );
  });

  it("shows who bought a sold container and offers no second sale", async () => {
    const page = await openContainer((api) => {
      api.get(CONTAINER, container({ status: "SOLD" }));
      api.get("/api/container-sales", [
        {
          id: 1,
          containerId: 42,
          customerId: 3,
          saleDate: "2026-08-05",
          containerCost: "130",
          commission: "12.5",
          totalAmount: "142.5",
        },
      ]);
    });
    expect(await screen.findByTestId("text-sale-customer")).toHaveTextContent("Kasama Traders");
    expect(screen.getByTestId("text-sale-total")).toHaveTextContent("142.5");
    await page.user.click(screen.getByRole("button", { name: "Actions" }));
    expect(await screen.findByRole("menuitem", { name: "Verify" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Sell Container" })).toBeNull();
  });
});

describe("undoing", () => {
  it("reverses an offload only after confirmation", async () => {
    const page = await openContainer((api) => {
      api.get(CONTAINER, container({ status: "OFFLOADED" }, { offloadId: 15 }));
      api.post(`${CONTAINER}/reverse-offload`, respond(409, { message: "Stock already sold" }));
    });
    await pick(page, "Actions", "Reverse Offload");
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await pick(page, "Actions", "Reverse Offload");
    await confirmDelete(page);
    expect(await screen.findByText("Stock already sold")).toBeInTheDocument();
    page.api.post(`${CONTAINER}/reverse-offload`, { success: true });
    await pick(page, "Actions", "Reverse Offload");
    await confirmDelete(page);
    expect(await screen.findByText("Container status restored to IN_TRANSIT")).toBeInTheDocument();
    expect(page.sent("POST", `${CONTAINER}/reverse-offload`)).toEqual([{}, {}]);
    await page.user.click(screen.getByRole("button", { name: "View Offload" }));
    expect(page.path()).toBe("/offloads/15");
  });

  it("says which POS sales the reversal made optional and which still count", async () => {
    const page = await openContainer((api) => {
      api.get(CONTAINER, container({ status: "OFFLOADED" }, { offloadId: 15 }));
      api.post(`${CONTAINER}/reverse-offload`, { success: true, heldSales: { suspended: 2, leftPosted: 1 } });
    });
    await pick(page, "Actions", "Reverse Offload");
    await confirmDelete(page);
    expect(
      await screen.findByText(
        "2 POS sales of this container's stock were made optional and no longer count. They are posted again when the container is offloaded again. 1 POS sale of this container's stock could not be made optional and still counts. Review it."
      )
    ).toBeInTheDocument();
  });

  it("deletes one order or the whole container", async () => {
    const page = await openContainer((api) => {
      api.delete("/api/purchase-orders/9", respond(409, { message: "Order is paid" }));
      api.delete(CONTAINER, respond(409, { message: "Container has sales" }));
    });
    await page.user.click(screen.getByTestId("button-delete-po-9"));
    await confirmDelete(page);
    expect(await screen.findByText("Order is paid")).toBeInTheDocument();
    page.api.delete("/api/purchase-orders/9", { success: true });
    page.api.get(CONTAINER, container({}, { pos: [], charges: [] }));
    await page.user.click(screen.getByTestId("button-delete-po-9"));
    await confirmDelete(page);
    expect(await screen.findByText("No purchase orders found")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-delete-container"));
    await confirmDelete(page);
    expect(await screen.findByText("Container has sales")).toBeInTheDocument();
    page.api.delete(CONTAINER, { success: true });
    await page.user.click(screen.getByTestId("button-delete-container"));
    await confirmDelete(page);
    await waitFor(() => expect(page.path()).toBe("/containers"));
  });

  it("lets a developer correct the supplier balance", async () => {
    const page = await openContainer((api) => api.post(`${CONTAINER}/sync-voucher`, { message: "2 vouchers fixed" }), {
      role: "Developer",
    });
    await pick(page, "Actions", "Sync Supplier Balance");
    expect(await screen.findByText("2 vouchers fixed")).toBeInTheDocument();
    page.api.post(`${CONTAINER}/sync-voucher`, respond(409, { message: "Period is closed" }));
    await pick(page, "Actions", "Sync Supplier Balance");
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
  });
});

describe("going on from the container", () => {
  it.each([
    ["Offload Container", "OTW"],
    ["Edit Offload", "OFFLOADED"],
  ])("opens the offload from %s", async (item, status) => {
    const page = await openContainer((api) => api.get(CONTAINER, container({ status })));
    await pick(page, "Actions", item);
    expect(await screen.findByRole("dialog", { name: /offload/i })).toBeInTheDocument();
  });

  it("goes to the comparison and to an order", async () => {
    const page = await openContainer();
    await pick(page, "Actions", "Verify");
    expect(page.path()).toBe("/containers/42/verification");
    page.unmount();
    const again = await openContainer();
    await again.user.click(screen.getByTestId("button-edit-po-9"));
    expect(again.path()).toBe("/purchase-orders/9/edit");
  });

  it("offers a reader nothing that changes the container", async () => {
    const page = await openContainer(undefined, { role: "View Only" });
    expect(screen.queryByTestId("button-delete-container")).toBeNull();
    expect(screen.queryByTestId("button-edit-po-9")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Actions" }));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Verify"]);
  });

  it("filters the extra charges without changing their total", async () => {
    await openContainer();
    expect(screen.getByRole("row", { name: /^Total Charges/i })).toHaveTextContent("30");
    expect(screen.getByRole("row", { name: /^Freight/ })).toHaveTextContent("30");
    expect(screen.getAllByText("Bags")[0]).toBeInTheDocument();
  });
});
