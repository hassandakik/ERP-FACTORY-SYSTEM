/**
 * Location Inventory WhatsApp actions for an open location: sending the stock
 * report now, the automatic schedule (load, validate, save) and the delivery
 * history with its retry.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openLocationInventory, openWarehouseGroups } from "./locationInventoryPage";
import type { RenderPageOptions } from "../pageHarness";

const SCHEDULE = {
  locationId: 5,
  enabled: true,
  frequency: "selected_days",
  daysOfWeek: [1, 3],
  sendTime: "07:30",
  timezone: "Africa/Kinshasa",
  includeCost: false,
  includeZeroStock: false,
  includeNegativeStock: true,
  stockGroupId: 1,
  categoryId: null,
  lastAttemptAt: "2026-12-01T07:30:00Z",
  lastSentAt: "2026-12-01T07:31:00Z",
  lastScheduledFor: "2026-12-01",
  lastStatus: "failed",
  lastError: "Group not reachable",
  nextSendAt: "2026-12-03T07:30:00Z",
};

const DELIVERY = {
  id: 41,
  source: "scheduled",
  retryOfId: null,
  status: "failed",
  includeCost: false,
  includeZeroStock: false,
  includeNegativeStock: true,
  stockGroupId: 1,
  stockGroupName: "Fruit",
  categoryId: null,
  categoryName: null,
  initiatedByUserId: null,
  initiatedByUsername: null,
  scheduledFor: "2026-12-01",
  destinationGroupName: "Stock Team",
  reportGeneratedAt: null,
  itemCount: 12,
  pageCount: 2,
  fileName: "warehouse.pdf",
  error: "Group not reachable",
  startedAt: "2026-12-01T07:30:00Z",
  completedAt: null,
  canRetry: true,
};

async function openWarehouse(options: RenderPageOptions = {}) {
  const page = openLocationInventory({
    ...options,
    api: (api) => {
      api.get("/api/locations/:id/whatsapp-schedule", SCHEDULE);
      api.get("/api/stock-groups", [
        { id: 1, name: "Fruit" },
        { id: 2, name: "Clothes" },
      ]);
      options.api?.(api);
    },
  });
  await openWarehouseGroups(page);
  return page;
}

describe("Location Inventory – WhatsApp stock reports", () => {
  it("sends the stock report without cost to the linked group", async () => {
    const page = await openWarehouse({
      api: (api) => api.post("/api/locations/:id/send-stock-whatsapp", { itemCount: 3, pageCount: 1 }),
    });
    const send = screen.getByTestId("button-send-location-stock-whatsapp");
    expect(send).toHaveAttribute("title", "Send stock to Stock Team");
    await page.user.click(send);
    await page.user.click(await screen.findByTestId("menu-send-stock-whatsapp-no-cost"));

    await waitFor(() =>
      expect(page.sent("POST", "/api/locations/5/send-stock-whatsapp")).toEqual([
        { includeCost: false, idempotencyKey: expect.any(String) },
      ])
    );
    expect(await screen.findAllByText("3 items sent in 1 PDF page without cost.")).not.toHaveLength(0);
  });

  it("reports a failed send", async () => {
    const page = await openWarehouse({
      api: (api) => api.post("/api/locations/:id/send-stock-whatsapp", respond(502, { message: "Gateway down" })),
    });
    await page.user.click(screen.getByTestId("button-send-location-stock-whatsapp"));
    await page.user.click(await screen.findByTestId("menu-send-stock-whatsapp-with-cost"));
    expect(await screen.findAllByText(/Gateway down/)).not.toHaveLength(0);
    expect(page.sent("POST", "/api/locations/5/send-stock-whatsapp")).toEqual([
      { includeCost: true, idempotencyKey: expect.any(String) },
    ]);
  });

  it("loads the saved schedule and saves the changed days and time with the exact PUT", async () => {
    const page = await openWarehouse({
      api: (api) =>
        api.put("/api/locations/:id/whatsapp-schedule", ({ body }) => ({ ...SCHEDULE, ...(body as object) })),
    });
    await page.user.click(screen.getByTestId("button-location-stock-schedule"));
    const dialog = await screen.findByRole("dialog", { name: /Automatic WhatsApp Stock Report/ });
    expect(await within(dialog).findByText("Group not reachable")).toBeInTheDocument();
    expect(within(dialog).getByTestId("input-location-stock-timezone")).toHaveValue("Africa/Kinshasa");
    expect(within(dialog).getByText(/Mon, Wed at 07:30 \(Africa\/Kinshasa\)/)).toHaveTextContent(
      "Active schedule: Mon, Wed at 07:30 (Africa/Kinshasa). Report: WITHOUT COST. Group: Fruit. All categories."
    );

    await page.user.click(within(dialog).getByTestId("button-location-stock-day-5"));
    const time = within(dialog).getByTestId("input-location-stock-send-time");
    await page.user.clear(time);
    await page.user.type(time, "18:45");
    await page.user.click(within(dialog).getByTestId("switch-location-stock-zero"));
    await page.user.click(within(dialog).getByTestId("button-save-location-stock-schedule"));

    await waitFor(() =>
      expect(page.sent("PUT", "/api/locations/5/whatsapp-schedule")).toEqual([
        {
          enabled: true,
          frequency: "selected_days",
          daysOfWeek: [1, 3, 5],
          sendTime: "18:45",
          timezone: "Africa/Kinshasa",
          includeCost: false,
          includeZeroStock: true,
          includeNegativeStock: true,
          stockGroupId: 1,
          categoryId: null,
        },
      ])
    );
    expect(
      await screen.findAllByText("Warehouse A will send WITHOUT COST at 18:45 (Africa/Kinshasa).")
    ).not.toHaveLength(0);
  });

  it("will not save a schedule with no days or no timezone", async () => {
    const page = await openWarehouse();
    await page.user.click(screen.getByTestId("button-location-stock-schedule"));
    const dialog = await screen.findByRole("dialog", { name: /Automatic WhatsApp Stock Report/ });
    await within(dialog).findByTestId("button-location-stock-day-1");
    await page.user.click(within(dialog).getByTestId("button-location-stock-day-1"));
    await page.user.click(within(dialog).getByTestId("button-location-stock-day-3"));
    expect(within(dialog).getByText("Select at least one day.")).toBeInTheDocument();
    expect(within(dialog).getByTestId("button-save-location-stock-schedule")).toBeDisabled();

    await page.user.click(within(dialog).getByTestId("button-location-stock-day-3"));
    await page.user.clear(within(dialog).getByTestId("input-location-stock-timezone"));
    expect(within(dialog).getByTestId("button-save-location-stock-schedule")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("shows a schedule load error and retries", async () => {
    const page = await openWarehouse({
      api: (api) =>
        api.get("/api/locations/:id/whatsapp-schedule", respond(500, { message: "Schedule store offline" })),
    });
    await page.user.click(screen.getByTestId("button-location-stock-schedule"));
    expect(await screen.findByText("Schedule store offline")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-location-stock-schedule")).toBeDisabled();
    page.api.get("/api/locations/:id/whatsapp-schedule", SCHEDULE);
    await page.user.click(screen.getByRole("button", { name: "Retry loading" }));
    expect(await screen.findByTestId("input-location-stock-timezone")).toHaveValue("Africa/Kinshasa");
  });

  it("lists delivery attempts and retries a failed one", async () => {
    const page = await openWarehouse({
      api: (api) => {
        api.get("/api/locations/:id/whatsapp-deliveries", {
          locationId: 5,
          deliveries: [DELIVERY],
          summary: {
            latestStatus: "failed",
            latestError: "Group not reachable",
            latestAt: "2026-12-01T07:30:00Z",
            lastSentAt: null,
            lastSentSource: null,
            lastSentIncludeCost: null,
          },
        });
        api.post("/api/locations/:id/whatsapp-deliveries/:deliveryId/retry", {
          itemCount: 12,
          destinationGroupName: "Stock Team",
        });
      },
    });
    await page.user.click(screen.getByTestId("button-location-stock-history"));
    const attempt = await screen.findByTestId("location-stock-delivery-41");
    expect(attempt).toHaveTextContent("Automatic");
    expect(attempt).toHaveTextContent("Items: 12");
    expect(attempt).toHaveTextContent("Stock group: Fruit");
    expect(attempt).toHaveTextContent("Filters: exclude zero · include negative");

    await page.user.click(within(attempt).getByTestId("button-retry-location-stock-delivery-41"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/locations/5/whatsapp-deliveries/41/retry")).toEqual([
        { idempotencyKey: expect.any(String) },
      ])
    );
    expect(await screen.findAllByText("12 items sent to Stock Team.")).not.toHaveLength(0);
  });

  it("explains an empty delivery history and a failed one", async () => {
    const page = await openWarehouse({
      api: (api) =>
        api.get("/api/locations/:id/whatsapp-deliveries", { locationId: 5, deliveries: [], summary: undefined }),
    });
    await page.user.click(screen.getByTestId("button-location-stock-history"));
    expect(
      await screen.findByText("No WhatsApp stock reports have been attempted for this location yet.")
    ).toBeInTheDocument();
    expect(screen.getByText("No attempts yet")).toBeInTheDocument();

    page.api.get("/api/locations/:id/whatsapp-deliveries", respond(500, { message: "History offline" }));
    await page.user.click(screen.getByTestId("button-refresh-location-stock-history"));
    expect(await screen.findByText("History offline")).toBeInTheDocument();
  });

  it("lets a View Only user read the schedule but not save it", async () => {
    const page = await openWarehouse({ role: "View Only" });
    expect(screen.queryByTestId("button-send-location-stock-whatsapp")).toBeNull();
    await page.user.click(screen.getByTestId("button-location-stock-schedule"));
    expect(await screen.findByTestId("input-location-stock-timezone")).toHaveValue("Africa/Kinshasa");
    expect(screen.getByTestId("button-save-location-stock-schedule")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });
});
