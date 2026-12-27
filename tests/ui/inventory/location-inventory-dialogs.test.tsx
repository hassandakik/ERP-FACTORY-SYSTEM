/**
 * Location Inventory: creating, renaming and deleting locations, archiving a
 * stock group, linking a WhatsApp group and the location PDF/Excel exports —
 * each sends exactly the request the server expects.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../pageHarness";
import { openLocation, openLocationInventory, openWarehouseGroups, SHOP, WAREHOUSE } from "./locationInventoryPage";

const files = vi.hoisted(() => ({ downloadFromUrl: vi.fn(async () => "file") }));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: files.downloadFromUrl,
}));

beforeEach(() => files.downloadFromUrl.mockClear());

describe("Location Inventory – location dialogs", () => {
  it("creates a location with the trimmed name", async () => {
    const page = openLocationInventory({ api: (api) => api.post("/api/locations", { id: 9, name: "Depot" }) });
    await page.user.click(await screen.findByTestId("button-create-location"));
    const dialog = await screen.findByRole("dialog", { name: "Add Location" });
    expect(within(dialog).getByTestId("button-confirm-create-location")).toBeDisabled();

    await page.user.type(within(dialog).getByTestId("input-create-location-name"), "  Depot  ");
    await page.user.click(within(dialog).getByTestId("button-confirm-create-location"));
    await waitFor(() => expect(page.sent("POST", "/api/locations")).toEqual([{ name: "Depot" }]));
    expect(await screen.findAllByText("Location created")).not.toHaveLength(0);
  });

  it("sends nothing for a blank location name", async () => {
    const page = openLocationInventory();
    await page.user.click(await screen.findByTestId("button-create-location"));
    await page.user.type(await screen.findByTestId("input-create-location-name"), "   {Enter}");
    expect(screen.getByTestId("button-confirm-create-location")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("reports a rejected location", async () => {
    const page = openLocationInventory({
      api: (api) => api.post("/api/locations", respond(409, { message: "Location already exists" })),
    });
    await page.user.click(await screen.findByTestId("button-create-location"));
    await page.user.type(await screen.findByTestId("input-create-location-name"), "Depot{Enter}");
    expect(await screen.findAllByText(/Location already exists/)).not.toHaveLength(0);
  });

  it("renames a location with its supplier deduction", async () => {
    const page = openLocationInventory({
      api: (api) => api.patch("/api/locations/:id", ({ body }) => ({ ...WAREHOUSE, ...(body as object) })),
    });
    await page.user.click(await screen.findByTestId(`button-rename-${WAREHOUSE.id}`));
    const name = await screen.findByTestId("input-rename-location");
    expect(name).toHaveValue("Warehouse A");
    expect(screen.getByTestId("input-rename-deduction")).toHaveValue("1.5");

    await page.user.clear(name);
    await page.user.type(name, "Main Depot");
    await page.user.clear(screen.getByTestId("input-rename-deduction"));
    await page.user.type(screen.getByTestId("input-rename-deduction"), "2.25");
    await page.user.click(screen.getByTestId("button-confirm-rename"));

    await waitFor(() =>
      expect(page.sent("PATCH", "/api/locations/5")).toEqual([
        { name: "Main Depot", supplierPartnerPayableDeductionPerQty: 2.25 },
      ])
    );
    expect(await screen.findAllByText('Renamed to "Main Depot".')).not.toHaveLength(0);
  });

  it("deletes the open location after confirmation", async () => {
    const page = openLocationInventory({ api: (api) => api.delete("/api/locations/:id", respond(204)) });
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-location-menu"));
    await page.user.click(await screen.findByTestId("menu-delete-location"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-location"));

    await waitFor(() => expect(page.api.callsTo("DELETE", "/api/locations/5")).toHaveLength(1));
    expect(await screen.findByText("2 of 2 locations")).toBeInTheDocument();
  });

  it("keeps the location open when the delete is refused", async () => {
    const page = openLocationInventory({
      api: (api) => api.delete("/api/locations/:id", respond(409, { message: "Location has stock" })),
    });
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-location-menu"));
    await page.user.click(await screen.findByTestId("menu-delete-location"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-location"));
    expect(await screen.findAllByText(/Location has stock/)).not.toHaveLength(0);
    expect(screen.getByTestId("row-group-1")).toBeInTheDocument();
  });

  it("archives the open stock group", async () => {
    const page = openLocationInventory({ api: (api) => api.post("/api/stock-group-archives", { id: 1 }) });
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("row-group-2"));
    await page.user.click(await screen.findByTestId("button-archive-group"));
    await page.user.click(await screen.findByTestId("button-confirm-archive-group"));

    await waitFor(() =>
      expect(page.sent("POST", "/api/stock-group-archives")).toEqual([{ locationId: 5, stockGroupId: 2 }])
    );
    expect(await screen.findByTestId("row-group-1")).toBeInTheDocument();
  });

  it("lists negative stock across all locations", async () => {
    const page = openLocationInventory({
      api: (api) =>
        api.get("/api/inventory/negative", [
          {
            id: 1,
            locationId: 5,
            locationName: "Warehouse A",
            stockItemId: 21,
            code: "C21",
            name: "Coat",
            quantity: "-2",
          },
          { id: 2, locationId: 6, locationName: "Shop B", stockItemId: 31, code: "C31", name: "Hat", quantity: "-1.5" },
        ]),
    });
    await screen.findByText("2 of 2 locations");
    await page.user.click(screen.getAllByTestId("button-negative-stock")[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("-2.00")).toBeInTheDocument();
    expect(within(dialog).getByText("-1.50")).toBeInTheDocument();

    await page.user.type(within(dialog).getByTestId("input-negative-stock-search"), "hat");
    await waitFor(() => expect(within(dialog).queryByText("Coat")).toBeNull());
    expect(within(dialog).getByText("Shop B")).toBeInTheDocument();
  });

  it("filters negative stock by quantity and location after the search", async () => {
    const page = openLocationInventory({
      api: (api) =>
        api.get("/api/inventory/negative", [
          {
            id: 1,
            locationId: 5,
            locationName: "Warehouse A",
            stockItemId: 21,
            code: "C21",
            name: "Coat",
            quantity: "-2",
          },
          { id: 2, locationId: 6, locationName: "Shop B", stockItemId: 31, code: "C31", name: "Hat", quantity: "-1.5" },
          { id: 3, locationId: 6, locationName: "Shop B", stockItemId: 41, code: "C41", name: "Cap", quantity: "-7" },
        ]),
    });
    await screen.findByText("2 of 2 locations");
    await page.user.click(screen.getAllByTestId("button-negative-stock")[0]);
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Cap");

    await page.user.click(within(dialog).getByTestId("negative-stock-desktop-quantity"));
    const picker = await screen.findByRole("dialog", { name: "Qty column filter" });
    await page.user.click(within(picker).getByText("Filter by condition"));
    await page.user.selectOptions(within(picker).getByLabelText("Condition operator"), "lte");
    await page.user.type(within(picker).getByLabelText("Condition value"), "-2");
    await page.user.click(within(picker).getByRole("button", { name: "Apply condition" }));

    await waitFor(() => expect(within(dialog).queryByText("Hat")).toBeNull());
    expect(within(dialog).getByText("Coat")).toBeInTheDocument();
    expect(within(dialog).getByTestId("negative-stock-filtered")).toHaveTextContent("Showing 2 of 3");

    await page.user.type(within(dialog).getByTestId("input-negative-stock-search"), "shop");
    await waitFor(() => expect(within(dialog).queryByText("Coat")).toBeNull());
    expect(within(dialog).getByText("Cap")).toBeInTheDocument();
    expect(within(dialog).getByTestId("negative-stock-filtered")).toHaveTextContent("Showing 1 of 2");
  });

  it("links a WhatsApp group to a location and enables its stock reports", async () => {
    const page = openLocationInventory({
      api: (api) => {
        api.get("/api/location-inventory/whatsapp/groups", [
          { id: "chat-1", name: "Stock Team", type: "group" },
          { id: "chat-2", name: "Shop Floor", type: "group" },
        ]);
        api.put("/api/locations/:id/whatsapp-settings", {
          ...SHOP,
          whatsappGroupChatId: "chat-2",
          whatsappGroupName: "Shop Floor",
          whatsappStockReportsEnabled: true,
        });
      },
    });
    await page.user.click(await screen.findByTestId(`button-wa-${SHOP.id}`));
    expect(await screen.findByText("No WhatsApp group is linked to this location.")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-location-wa-group-search"), "shop");
    await page.user.click(await screen.findByTestId("option-location-wa-group-chat-2"));
    await page.user.click(screen.getByTestId("switch-location-wa-enabled"));
    await page.user.click(screen.getByTestId("button-confirm-wa-group"));

    await waitFor(() =>
      expect(page.sent("PUT", "/api/locations/6/whatsapp-settings")).toEqual([
        { whatsappGroupChatId: "chat-2", enabled: true },
      ])
    );
    expect(await screen.findAllByText("Shop Floor is enabled for location stock reports.")).not.toHaveLength(0);
  });

  it("sends a test message and can unlink the group", async () => {
    const page = openLocationInventory({
      api: (api) => {
        api.get("/api/location-inventory/whatsapp/groups", [{ id: "chat-1", name: "Stock Team", type: "group" }]);
        api.post("/api/locations/:id/whatsapp-test", { message: "Test delivered" });
        api.put("/api/locations/:id/whatsapp-settings", { ...WAREHOUSE, whatsappGroupChatId: null });
      },
    });
    await page.user.click(await screen.findByTestId(`button-wa-${WAREHOUSE.id}`));
    await page.user.click(await screen.findByTestId("button-test-location-wa-group"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/locations/5/whatsapp-test")).toEqual([{ whatsappGroupChatId: "chat-1" }])
    );
    expect(await screen.findAllByText("Test delivered")).not.toHaveLength(0);

    await page.user.click(screen.getByTestId("button-unlink-location-wa-group"));
    expect(screen.getByTestId("button-test-location-wa-group")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-confirm-wa-group"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/locations/5/whatsapp-settings")).toEqual([
        { whatsappGroupChatId: null, enabled: false },
      ])
    );
  });

  it("explains when WhatsApp groups cannot be loaded and retries", async () => {
    const page = openLocationInventory({
      api: (api) =>
        api.get("/api/location-inventory/whatsapp/groups", respond(503, { message: "WhatsApp is disconnected" })),
    });
    await page.user.click(await screen.findByTestId(`button-wa-${SHOP.id}`));
    expect(await screen.findByText("WhatsApp is disconnected")).toBeInTheDocument();
    page.api.get("/api/location-inventory/whatsapp/groups", []);
    await page.user.click(screen.getByTestId("button-retry-location-wa-groups"));
    expect(await screen.findByText("No WhatsApp groups found")).toBeInTheDocument();
  });

  it("downloads the location's Excel and PDF reports from the server", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-export-dropdown"));
    await page.user.click(await screen.findByTestId("menu-export-excel"));
    await page.user.click(screen.getByTestId("button-export-dropdown"));
    await page.user.click(await screen.findByTestId("menu-export-pdf-cost"));
    await page.user.click(screen.getByTestId("button-export-group-1"));
    await page.user.click(await screen.findByTestId("menu-export-group-pdf-nocost-1"));

    await waitFor(() => expect(files.downloadFromUrl).toHaveBeenCalledTimes(3));
    expect(files.downloadFromUrl.mock.calls.map((call) => (call as unknown[])[0])).toEqual([
      "/api/locations/5/inventory/export",
      "/api/locations/5/inventory/pdf?includeCost=1",
      "/api/locations/5/inventory/pdf/stock-group/1?includeCost=0",
    ]);
  });

  it("reports a failed export", async () => {
    files.downloadFromUrl.mockRejectedValueOnce(new Error("Server busy"));
    const page = openLocationInventory();
    await openLocation(page);
    await page.user.click(await screen.findByTestId("button-export-dropdown"));
    await page.user.click(await screen.findByTestId("menu-export-excel"));
    expect(await screen.findAllByText("Server busy")).not.toHaveLength(0);
  });
});
