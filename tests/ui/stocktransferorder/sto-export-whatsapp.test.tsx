/**
 * The Export menu: the Truck Trip workbook with and without cost, and the
 * "Send to WhatsApp (without Cost)" dialog that posts the order to one or two
 * saved groups.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { format } from "date-fns";
import { vi } from "vitest";
import type { FakeApi } from "../fakeApi";
import { respond, type RenderedPage } from "../pageHarness";
import { SHOP, WAREHOUSE, orderItem } from "./stoFixtures";
import { openOrder, waitForOrderRows } from "./stoPage";

const downloads = vi.hoisted(() => ({ files: [] as Array<{ blob: Blob; name: string }> }));
vi.mock("@/lib/downloadBlob", () => ({
  BLOB_DOWNLOAD_GRACE_MS: 0,
  downloadBlob: (blob: Blob, name: string) => downloads.files.push({ blob, name }),
}));
beforeEach(() => {
  downloads.files.length = 0;
});

const GROUPS_URL = "/api/stock-transfer-order/whatsapp-groups";
const SEND_URL = "/api/stock-transfer-order/send-whatsapp";
const GROUPS = [
  { id: 1, name: "Depot team", chatId: "1@g.us" },
  { id: 2, name: "Drivers", chatId: "2@g.us" },
  { id: 3, name: "Managers", chatId: "3@g.us" },
];
const LINES = [
  orderItem({ quantity: 4, rate: 25 }),
  orderItem({
    stockItemId: 21,
    stockItemName: "Shoes",
    sourceLocationId: WAREHOUSE.id,
    sourceLocationName: "Warehouse",
    quantity: 3,
    rate: 50,
  }),
];

/** An order restored from a draft: Shirts 4 from the Yard and Shoes 3 from the Warehouse, to the Shop. */
async function openWithOrder(api?: (api: FakeApi) => void, destination: number | null = SHOP.id) {
  const page = openOrder({ sources: [1], draft: { destinationLocationId: destination, orderItems: LINES }, api });
  await page.user.click(await screen.findByRole("button", { name: "Restore Draft" }));
  await waitForOrderRows(2);
  return page;
}

async function exportMenu(page: RenderedPage, item: string) {
  await page.user.click(screen.getByTestId("button-export-order"));
  await page.user.click(await screen.findByRole("menuitem", { name: item }));
}

async function sheetRows(blob: Blob): Promise<unknown[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await blob.arrayBuffer());
  const rows: unknown[][] = [];
  defined(workbook.getWorksheet("Truck Trip"), "workbook.getWorksheet('Truck Trip')").eachRow((row) =>
    rows.push((row.values as unknown[]).slice(1))
  );
  return rows;
}

describe("Export the order", () => {
  it("downloads the Truck Trip workbook without cost, grouped by source location", async () => {
    const page = await openWithOrder();
    await exportMenu(page, "Export without Cost");
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    const name = `Truck_Trip_Shop_${format(new Date(), "yyyy-MM-dd")}.xlsx`;
    expect(downloads.files[0].name).toBe(name);
    const rows = await sheetRows(downloads.files[0].blob);
    expect(rows.slice(1)).toEqual([
      ["TRUCK TRIP", "DESTINATION:", "Shop"],
      ["TRUCK TRIP", "DATE :", format(new Date(), "dd/MM/yyyy")],
      ["ITEM  NAME", "LOCATION", "Quantity"],
      ["Shirts", "Yard", 4],
      ["TOTAL YARD", "TOTAL YARD", 4],
      ["Shoes", "Warehouse", 3],
      ["TOTAL WAREHOUSE", "TOTAL WAREHOUSE", 3],
      ["TOTAL", "TOTAL", 7],
    ]);
    expect(await screen.findByText(`Downloaded ${name} with 2 items.`)).toBeInTheDocument();
  });

  it("adds rates and amounts when exporting with cost", async () => {
    const page = await openWithOrder();
    await exportMenu(page, "Export with Cost");
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    const rows = await sheetRows(downloads.files[0].blob);
    expect(rows.slice(rows.findIndex((row) => row[0] === "ITEM  NAME"))).toEqual([
      ["ITEM  NAME", "LOCATION", "Quantity", "Rate", "Amount"],
      ["Shirts", "Yard", 4, 25, 100],
      ["TOTAL YARD", "TOTAL YARD", 4, "", 100],
      ["Shoes", "Warehouse", 3, 50, 150],
      ["TOTAL WAREHOUSE", "TOTAL WAREHOUSE", 3, "", 150],
      ["TOTAL", "TOTAL", 7, "", 250],
    ]);
  });

  it("offers no export while the order is empty", async () => {
    const page = openOrder();
    await page.user.click(await screen.findByTestId("button-export-order"));
    expect(await screen.findByRole("menuitem", { name: "Export without Cost" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(screen.getByRole("menuitem", { name: "Export with Cost" })).toHaveAttribute("aria-disabled", "true");
    expect(downloads.files).toEqual([]);
  });
});

describe("Send to WhatsApp", () => {
  const groups =
    (connected = true) =>
    (api: FakeApi) =>
      api.get(GROUPS_URL, { groups: GROUPS, connected });

  it("sends the order without cost to at most two groups and shows each result", async () => {
    const page = await openWithOrder((api) => {
      groups()(api);
      api.post(SEND_URL, {
        ok: false,
        sent: 1,
        failed: 1,
        results: [
          { groupId: 1, name: "Depot team", success: true },
          { groupId: 3, name: "Managers", success: false, error: "Not a group member" },
        ],
      });
    });
    await exportMenu(page, "Send to WhatsApp (without Cost)");
    const dialog = await screen.findByRole("dialog", { name: "Send Transfer to WhatsApp" });
    await page.user.click(await within(dialog).findByRole("checkbox", { name: /Depot team/ }));
    await page.user.click(within(dialog).getByRole("checkbox", { name: /Managers/ }));
    expect(within(dialog).getByRole("checkbox", { name: /Drivers/ })).toBeDisabled();
    expect(dialog).toHaveTextContent("Selected 2 of 2 maximum.");
    await page.user.click(within(dialog).getByRole("button", { name: "Send to 2 Groups" }));

    await waitFor(() => expect(page.sent("POST", SEND_URL)).toHaveLength(1));
    expect(page.sent("POST", SEND_URL)[0]).toEqual({
      groupIds: [1, 3],
      transferDate: format(new Date(), "yyyy-MM-dd"),
      destination: "Shop",
      items: [
        { stockItemName: "Shirts", sourceLocationName: "Yard", quantity: 4 },
        { stockItemName: "Shoes", sourceLocationName: "Warehouse", quantity: 3 },
      ],
    });
    expect(await within(dialog).findByText("Not a group member")).toBeInTheDocument();
    expect(within(dialog).getByText("Sent")).toBeInTheDocument();
    expect(screen.getByText("Sent to 1 group(s); 1 unsuccessful.")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp delivery incomplete")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Send to 2 Groups" })).toBeDisabled();

    // Changing the choice clears the result so the order can be sent again.
    await page.user.click(within(dialog).getByRole("checkbox", { name: /Managers/ }));
    expect(within(dialog).getByRole("button", { name: "Send to 1 Group" })).toBeEnabled();
  });

  it("reports a failed send", async () => {
    const page = await openWithOrder((api) => {
      groups()(api);
      api.post(SEND_URL, respond(502, { message: "WhatsApp provider unavailable" }));
    });
    await exportMenu(page, "Send to WhatsApp (without Cost)");
    const dialog = await screen.findByRole("dialog", { name: "Send Transfer to WhatsApp" });
    await page.user.click(await within(dialog).findByRole("checkbox", { name: /Drivers/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Send to 1 Group" }));
    expect(await screen.findByText("WhatsApp send failed")).toBeInTheDocument();
    expect(screen.getByText(/WhatsApp provider unavailable/)).toBeInTheDocument();
  });

  it("cannot send without a destination, and sends nothing", async () => {
    const page = await openWithOrder(groups(), null);
    await exportMenu(page, "Send to WhatsApp (without Cost)");
    const dialog = await screen.findByRole("dialog", { name: "Send Transfer to WhatsApp" });
    await page.user.click(await within(dialog).findByRole("checkbox", { name: /Drivers/ }));
    expect(within(dialog).getByRole("button", { name: "Send to 1 Group" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("warns when the main WhatsApp account is not connected", async () => {
    const page = await openWithOrder(groups(false));
    await exportMenu(page, "Send to WhatsApp (without Cost)");
    const dialog = await screen.findByRole("dialog", { name: "Send Transfer to WhatsApp" });
    expect(
      await within(dialog).findByText("The main WhatsApp instance is not connected and enabled.")
    ).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("checkbox", { name: /Drivers/ }));
    expect(within(dialog).getByRole("button", { name: "Send to 1 Group" })).toBeDisabled();
    await page.user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Send Transfer to WhatsApp" })).toBeNull());
  });

  it("says when no groups are saved or they cannot load", async () => {
    const page = await openWithOrder((api) => api.get(GROUPS_URL, { groups: [], connected: true }));
    await exportMenu(page, "Send to WhatsApp (without Cost)");
    expect(await screen.findByText(/No groups configured for this company/)).toBeInTheDocument();
  });

  it("explains when the saved groups cannot load", async () => {
    const page = await openWithOrder((api) => api.get(GROUPS_URL, respond(500, { message: "down" })));
    await exportMenu(page, "Send to WhatsApp (without Cost)");
    expect(await screen.findByText("Unable to load saved WhatsApp groups.")).toBeInTheDocument();
  });
});
