/** Editing a purchase order: lines, charges, who pays the freight, and what is saved. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import PurchaseOrderEdit from "@/pages/purchaseorderedit/PurchaseOrderEdit";
import { choose, fill } from "../pageControls";
import { renderPage, respond } from "../pageHarness";
import { openPurchaseOrder, PO, purchaseOrder } from "./purchaseOrder";

const save = () => screen.getByRole("button", { name: "Save" });
const total = () => screen.getByText("Grand Total:").nextElementSibling?.textContent;

describe("an ordinary purchase order", () => {
  it("displays only significant decimal digits, keeps fractional quantity precision, and resets changes", async () => {
    const po = purchaseOrder();
    po.items[0] = { ...po.items[0], quantity: "10.1250", rate: "20.00" };
    const page = await openPurchaseOrder(po);
    expect(screen.getByTestId("input-quantity-0")).toHaveValue("10.125");
    expect(screen.getByTestId("input-rate-0")).toHaveValue("20");
    expect(screen.getByTestId("input-freight")).toHaveValue("100");
    fill(screen.getByRole("textbox", { name: "Search Items" }), "Bags");
    expect(screen.queryByTestId("row-item-0")).toBeNull();
    expect(screen.getByTestId("row-item-1")).toBeInTheDocument();
    fill(screen.getByRole("textbox", { name: "Search Items" }), "");
    fill("input-quantity-0", "9.125");
    await page.user.click(screen.getByTestId("button-reset-order"));
    expect(screen.getByTestId("input-quantity-0")).toHaveValue("10.125");
    expect(page.sent("PATCH", PO)).toHaveLength(0);
  });

  it("adds up lines and charges and saves the whole order", async () => {
    const page = await openPurchaseOrder();
    expect(total()).toBe("$362");
    expect(await screen.findByDisplayValue("Bags")).toBeInTheDocument();
    fill(screen.getByLabelText("PO Number"), "PO-70A");
    await choose(page, screen.getByRole("combobox", { name: "Status" }), "Closed");
    await choose(page, screen.getByRole("combobox", { name: "Currency" }), "EUR");
    fill("input-quantity-0", "12");
    fill("input-rate-1", "11");
    await page.user.click(screen.getByRole("button", { name: "Add Item" }));
    await page.user.type(screen.getByTestId("input-item-name-2"), "ht");
    await page.user.keyboard("{Enter}");
    expect(await screen.findByDisplayValue("Hats")).toBeInTheDocument();
    fill("input-quantity-2", "3");
    fill("input-rate-2", "4");
    for (const [label, value] of [
      ["Freight", "150"],
      ["Surcharge", "1"],
      ["Fumigation", "2"],
      ["Document Charges", "3"],
      ["Discount", "4"],
      ["Other Charges", "5"],
    ])
      fill(screen.getByLabelText(label), value);
    expect(total()).toBe("$464");
    await page.user.click(save());
    await waitFor(() =>
      expect(page.sent("PATCH", PO)).toEqual([
        {
          poNumber: "PO-70A",
          currency: "EUR",
          status: "Closed",
          items: [
            { id: 1, stockItemId: 11, itemName: "Shoes", quantity: "12", rate: "20.00" },
            { id: 2, stockItemId: 12, itemName: "", quantity: "5", rate: "11" },
            { stockItemId: 13, itemName: "Hats", quantity: "3", rate: "4" },
          ],
          freight: "150",
          surcharge: "1",
          fumigation: "2",
          documentCharges: "3.00",
          discount: "4",
          otherCharges: "5",
          freightPaidBy: "supplier",
          freightOwnAccountId: null,
          freightParentAccountId: null,
        },
      ])
    );
    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(screen.getByText("Purchase Order Updated")).toBeInTheDocument();
  });

  it("sends the version it loaded and explains a save refused as stale", async () => {
    const stale = { code: "STALE_DOCUMENT", message: "Someone else saved this document after you opened it." };
    const page = await openPurchaseOrder(purchaseOrder({ editVersion: "po-70-loaded" }), {
      api: (api) => api.patch(PO, respond(409, stale)),
    });
    fill(screen.getByLabelText("Freight"), "150");
    await page.user.click(save());
    expect(
      await screen.findByText(
        "Someone else saved this document after you opened it. Reload it to see their changes, then make your edit again."
      )
    ).toBeInTheDocument();
    expect(page.sent("PATCH", PO)[0]).toMatchObject({ freight: "150", expectedVersion: "po-70-loaded" });
    expect(page.path()).toBe("/purchase-orders/70/edit");
  });

  it("picks an item with the arrows, or with the mouse, and moves on with Tab", async () => {
    const page = await openPurchaseOrder();
    const first = screen.getByTestId("input-item-name-0");
    await page.user.click(first);
    await page.user.clear(first);
    expect(await screen.findByText("Search Items")).toBeInTheDocument();
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    await waitFor(() => expect(first).toHaveValue("Bags"));
    // Picking an item moves on to its quantity a moment later; clicking back before that loses the focus again.
    await waitFor(() => expect(screen.getByTestId("input-quantity-0")).toHaveFocus());
    await page.user.click(first);
    await page.user.keyboard("{Tab}");
    await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveFocus());
    await page.user.clear(screen.getByTestId("input-item-name-1"));
    fireEvent.mouseDown(await screen.findByTestId("button-suggest-item-13"));
    await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue("Hats"));
    await waitFor(() => expect(screen.getByTestId("input-quantity-1")).toHaveFocus());
    await page.user.click(screen.getByTestId("input-item-name-1"));
    await page.user.type(screen.getByTestId("input-item-name-1"), "zzz");
    expect(await screen.findByText("No items found")).toBeInTheDocument();
    await page.user.keyboard("{Tab}");
    await waitFor(() => expect(screen.queryByText("Search Items")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue("Hats"));
  });

  it("asks for what is missing before saving", async () => {
    const page = await openPurchaseOrder();
    fill(screen.getByLabelText("PO Number"), " ");
    await page.user.click(save());
    expect(await screen.findByText("PO Number is required")).toBeInTheDocument();
    fill(screen.getByLabelText("PO Number"), "PO-70");
    await page.user.click(screen.getByRole("button", { name: "Parent Co." }));
    await page.user.click(save());
    expect(await screen.findByText("Select a parent company account for the freight.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-remove-item-1"));
    await page.user.click(screen.getByTestId("button-remove-item-0"));
    expect(screen.getByText(/No items. Click/)).toBeInTheDocument();
    await page.user.click(save());
    expect(await screen.findByText("At least one line item is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("lets the parent company pay the freight, and the supplier again", async () => {
    const page = await openPurchaseOrder();
    await page.user.click(screen.getByRole("button", { name: "Parent Co." }));
    await choose(page, screen.getByRole("combobox", { name: "Select account..." }), /Parent Bank/);
    await page.user.click(save());
    await waitFor(() =>
      expect(page.sent("PATCH", PO)).toEqual([
        expect.objectContaining({ freightPaidBy: "parent", freightParentAccountId: 61, freightOwnAccountId: null }),
      ])
    );
    page.unmount();
    const again = await openPurchaseOrder(purchaseOrder({ freightPaidBy: "parent", freightParentAccountId: 61 }));
    await again.user.click(screen.getByRole("button", { name: "By Supplier" }));
    await again.user.click(save());
    await waitFor(() =>
      expect(again.sent("PATCH", PO)).toEqual([
        expect.objectContaining({ freightPaidBy: "supplier", freightParentAccountId: null }),
      ])
    );
  });

  it("lets a factory pay the freight from its own account", async () => {
    const page = await openPurchaseOrder(purchaseOrder(), { company: { companyType: "factory" } });
    await page.user.click(screen.getByRole("button", { name: "Own Account" }));
    await page.user.click(save());
    expect(await screen.findByText("Select an account for the freight payment.")).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Select account..." }), /Own Freight/);
    await page.user.click(save());
    await waitFor(() =>
      expect(page.sent("PATCH", PO)).toEqual([
        expect.objectContaining({ freightPaidBy: "own", freightOwnAccountId: 62, freightParentAccountId: null }),
      ])
    );
  });

  it("edits a Kwacha order in its original prices", async () => {
    const page = await openPurchaseOrder(
      purchaseOrder({
        currency: "ZMW",
        historicalExchangeRate: "25",
        historicalRateDate: "2026-01-05",
        nativeFreight: "2500",
        items: [
          {
            id: 1,
            stockItemId: 11,
            itemName: "Shoes",
            quantity: "10",
            rate: "20.00",
            nativeRate: "500",
            nativeLineTotal: "5000",
          },
        ],
      })
    );
    expect(screen.getByText(/K25 per USD as of 2026-01-05/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Currency" })).toBeDisabled();
    expect(total()).toBe("K7,500");
    await page.user.click(save());
    await waitFor(() =>
      expect(page.sent("PATCH", PO)).toEqual([
        expect.objectContaining({
          currency: "ZMW",
          freight: "2500",
          surcharge: "0",
          items: [expect.objectContaining({ rate: "500" })],
        }),
      ])
    );
  });

  it("keeps the order open when the save is refused, and can be left", async () => {
    const page = await openPurchaseOrder(purchaseOrder(), {
      api: (api) => api.patch(PO, respond(409, { message: "The container is closed" })),
    });
    await page.user.click(save());
    expect(await screen.findByText("Update Failed")).toBeInTheDocument();
    expect(screen.getByText("The container is closed")).toBeInTheDocument();
    expect(page.path()).toBe("/purchase-orders/70/edit");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.path()).toBe("/daybook");
  });

  it("synchronises the parent journal and reports each outcome", async () => {
    const page = await openPurchaseOrder(purchaseOrder(), {
      api: (api) => api.post(`${PO}/sync-parent-voucher`, { found: true, intercoTotal: "362.00" }),
    });
    const sync = screen.getByRole("button", { name: "Sync PO & Parent JV" });
    await page.user.click(sync);
    expect(await screen.findByText("Updated to 362.00")).toBeInTheDocument();
    page.api.post(`${PO}/sync-parent-voucher`, { found: false });
    await page.user.click(sync);
    expect(await screen.findByText("No Parent JV Found")).toBeInTheDocument();
    page.api.post(`${PO}/sync-parent-voucher`, respond(400, { message: "Period closed" }));
    await page.user.click(sync);
    expect(await screen.findByText("Sync Failed")).toBeInTheDocument();
    expect(page.sent("POST", `${PO}/sync-parent-voucher`)).toEqual([{}, {}, {}]);
  });

  it("offers the way back when the order cannot be loaded", async () => {
    const page = renderPage(<PurchaseOrderEdit />, {
      route: "/purchase-orders/70/edit",
      api: (api) => api.get(PO, respond(404, { message: "Not found" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Back to Daybook" }, { timeout: 5000 }));
    expect(page.path()).toBe("/daybook");
  });
});
