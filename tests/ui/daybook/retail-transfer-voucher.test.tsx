/**
 * Daybook: the Retail stock transfer voucher dialog. Shows the shipment, and lets
 * an editor change quantities, lines and notes of a transfer that has not been
 * dispatched, saving against the revision it loaded.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { RetailTransferVoucherDialog } from "@/pages/daybook/RetailTransferVoucherDialog";
import { retailItem } from "../pos/retailPosFixtures";

const URL = "/api/daybook/retail-transfers/14";
const item = (variantId: number, name: string, quantity: number, barcode: string) => ({
  variantId,
  quantity,
  name,
  code: "C-" + variantId,
  barcode,
  color: "Blue",
  size: "M",
  imageUrls: [],
});
const transfer = (over: Record<string, unknown> = {}) => ({
  id: 14,
  voucherNumber: "RT-0014",
  voucherDate: "2026-11-28",
  fromLocationId: 5,
  toLocationId: 6,
  fromLocationName: "Downtown Store",
  toLocationName: "Airport Kiosk",
  notes: "Weekend restock",
  status: "otw",
  revision: 3,
  canEditItems: true,
  items: [item(101, "Linen Shirt", 4, "200001"), item(102, "Slim Jeans", 2, "200002")],
  ...over,
});

function open(props: { canEdit?: boolean; initiallyEditing?: boolean }, api: RenderPageOptions["api"]) {
  const onClose = vi.fn();
  const page = renderPage(
    <RetailTransferVoucherDialog
      companyId={1}
      transferId={14}
      initiallyEditing={props.initiallyEditing ?? false}
      canEdit={props.canEdit ?? true}
      onClose={onClose}
    />,
    { api }
  );
  return { page, onClose };
}
const dialog = () => screen.getByRole("dialog");

describe("Retail stock transfer voucher dialog", () => {
  it("shows the shipment read-only: route, status, lines and total units", async () => {
    const { page } = open({ canEdit: false }, (api) => api.get(URL, transfer()));
    expect(screen.getByText("Loading transfer…")).toBeInTheDocument();
    expect(await within(dialog()).findByText("Airport Kiosk")).toBeInTheDocument();
    expect(within(dialog()).getByRole("heading", { name: "Stock transfer details" })).toBeInTheDocument();
    expect(within(dialog()).getByText("RT-0014 · 2026-11-28")).toBeInTheDocument();
    expect(within(dialog()).getByText("Downtown Store")).toBeInTheDocument();
    expect(within(dialog()).getByText("In transit")).toBeInTheDocument();
    expect(within(dialog()).getByText("Total units").nextSibling).toHaveTextContent("6");
    expect(within(dialog()).getByText("4 qty")).toBeInTheDocument();
    expect(within(dialog()).getByText("C-102 · Blue · M · 200002")).toBeInTheDocument();
    expect(within(dialog()).getByText("Weekend restock")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Edit transfer" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("labels received transfers and empty notes", async () => {
    open({ canEdit: false }, (api) => api.get(URL, transfer({ status: "received", notes: "" })));
    expect(await within(dialog()).findByText("Received")).toBeInTheDocument();
    expect(within(dialog()).getByText("No notes")).toBeInTheDocument();
  });

  it("shows a load error with a working Retry", async () => {
    let calls = 0;
    const { page } = open({}, (api) =>
      api.get(URL, () => (calls++ === 0 ? respond(500, { message: "Transfer store unavailable" }) : transfer()))
    );
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Transfer store unavailable");
    await page.user.click(within(dialog()).getByRole("button", { name: "Try again" }));
    expect(await within(dialog()).findByText("Airport Kiosk")).toBeInTheDocument();
  });

  it("edits quantities, removes and adds lines, and saves against the loaded revision", async () => {
    const saved = transfer({
      revision: 4,
      notes: "Weekend restock + belts",
      items: [item(101, "Linen Shirt", 3, "200001"), item(103, "Canvas Belt", 1, "200003")],
    });
    let current: ReturnType<typeof transfer> = transfer();
    const { page } = open({}, (api) => {
      api.get(URL, () => current);
      api.get("/api/pos/retail/items", [
        retailItem(), // already on the transfer: not offered again
        retailItem({ variantId: 104, name: "Wool Scarf", barcode: "200004", quantity: 0 }), // out of stock at source
        retailItem({ variantId: 103, name: "Canvas Belt", color: "Tan", size: "L", barcode: "200003", quantity: 9 }),
      ]);
      api.patch(URL, () => {
        current = saved;
        return saved;
      });
    });
    await page.user.click(await within(dialog()).findByRole("button", { name: "Edit transfer" }));
    expect(within(dialog()).getByRole("heading", { name: "Edit stock transfer" })).toBeInTheDocument();

    const shirt = within(dialog()).getByLabelText("Quantity for Linen Shirt 200001");
    await page.user.clear(shirt);
    await page.user.type(shirt, "3");
    await page.user.click(within(dialog()).getByRole("button", { name: "Remove Slim Jeans" }));

    await page.user.type(within(dialog()).getByPlaceholderText("Search item or barcode at source location…"), "be");
    const belt = await within(dialog()).findByRole("button", { name: "Canvas Belt · Tan · L · 200003" });
    expect(within(dialog()).queryByRole("button", { name: /Wool Scarf/ })).toBeNull();
    expect(within(dialog()).queryByRole("button", { name: /Linen Shirt ·/ })).toBeNull();
    const search = defined(
      page.api.callsTo("GET", "/api/pos/retail/items").at(-1),
      "...GET', '/api/pos/retail/items').at(-1)"
    );
    expect(search.query.get("locationId")).toBe("5");
    expect(search.query.get("search")).toBe("be");
    await page.user.click(belt);
    expect(within(dialog()).getByLabelText("Quantity for Canvas Belt 200003")).toHaveValue("1");
    expect(within(dialog()).getByText("Total units").nextSibling).toHaveTextContent("4");

    const notes = within(dialog()).getByLabelText("Transfer notes");
    await page.user.type(notes, " + belts");
    await page.user.click(within(dialog()).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(page.sent("PATCH", URL)).toEqual([
        {
          expectedRevision: 3,
          notes: "Weekend restock + belts",
          items: [
            { variantId: 101, quantity: 3 },
            { variantId: 103, quantity: 1 },
          ],
        },
      ])
    );
    expect(await screen.findByText("Stock transfer updated")).toBeInTheDocument();
    expect(within(dialog()).getByRole("heading", { name: "Stock transfer details" })).toBeInTheDocument();
    expect(within(dialog()).getByText("3 qty")).toBeInTheDocument();
    expect(within(dialog()).getByText("Weekend restock + belts")).toBeInTheDocument();
  });

  it("refuses a zero quantity without sending anything", async () => {
    const { page } = open({ initiallyEditing: true }, (api) => api.get(URL, transfer()));
    const shirt = await within(dialog()).findByLabelText("Quantity for Linen Shirt 200001");
    await page.user.clear(shirt);
    await page.user.type(shirt, "0");
    await page.user.click(within(dialog()).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter valid quantities and retain at least one item")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("keeps a dispatched transfer's quantities fixed and only lets notes change", async () => {
    const { page } = open({ initiallyEditing: true }, (api) => {
      api.get(URL, transfer({ canEditItems: false }));
      api.patch(URL, respond(409, { message: "Transfer changed since you opened it (revision 4)." }));
    });
    expect(
      await within(dialog()).findByText(
        "Dispatched transfers retain their original shipment quantities. Notes can be edited."
      )
    ).toBeInTheDocument();
    expect(within(dialog()).queryByLabelText(/Quantity for/)).toBeNull();
    expect(within(dialog()).queryByPlaceholderText("Search item or barcode at source location…")).toBeNull();
    await page.user.type(within(dialog()).getByLabelText("Transfer notes"), " (driver: Musa)");
    await page.user.click(within(dialog()).getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(page.sent("PATCH", URL)).toEqual([
        {
          expectedRevision: 3,
          notes: "Weekend restock (driver: Musa)",
          items: [
            { variantId: 101, quantity: 4 },
            { variantId: 102, quantity: 2 },
          ],
        },
      ])
    );
    expect(await screen.findByText("Transfer update refused")).toBeInTheDocument();
    // The message is briefly in the page twice: on screen and in the screen reader announcement.
    expect(screen.getAllByText(/Transfer changed since you opened it \(revision 4\)\./)[0]).toBeInTheDocument();
    expect(within(dialog()).getByRole("heading", { name: "Edit stock transfer" })).toBeInTheDocument();
  });

  it("Cancel discards edits and returns to the saved shipment", async () => {
    const { page } = open({ initiallyEditing: true }, (api) => api.get(URL, transfer()));
    await page.user.click(await within(dialog()).findByRole("button", { name: "Remove Slim Jeans" }));
    expect(within(dialog()).queryByText("Slim Jeans")).toBeNull();
    await page.user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    expect(within(dialog()).getByText("Slim Jeans")).toBeInTheDocument();
    expect(within(dialog()).getByText("Total units").nextSibling).toHaveTextContent("6");
    expect(page.writes()).toEqual([]);
  });

  it("opens read-only even when asked to edit, if the user cannot edit", async () => {
    const { page, onClose } = open({ initiallyEditing: true, canEdit: false }, (api) => api.get(URL, transfer()));
    expect(await within(dialog()).findByText("4 qty")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Save changes" })).toBeNull();
    await page.user.click(within(dialog()).getByRole("button", { name: "Close dialog" }));
    expect(onClose).toHaveBeenCalled();
  });
});
