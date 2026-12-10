/**
 * Container availability on the shipping board: adding, editing, archiving,
 * restoring and deleting rows with their exact requests, and the read-only view.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AvailRow } from "@/pages/factory/factoryshippingcontainers/types";
import { respond, type RenderedPage } from "../../pageHarness";
import { openShipping, type ShippingOptions } from "./shippingFixtures";

const AVAIL = "/api/factory/shipping-availability";
const MAERSK: AvailRow = {
  id: 1,
  date: "2026-12-10",
  shippingCompany: "Maersk",
  availableContainers: 4,
  note: "Ask for 40ft",
  details: null,
  isArchived: false,
  archivedAt: null,
};
const MSC: AvailRow = {
  ...MAERSK,
  id: 2,
  shippingCompany: "MSC",
  availableContainers: 1,
  note: null,
  isArchived: true,
  archivedAt: "2026-11-20T09:00:00.000Z",
};

function openAvailability(options: ShippingOptions = {}): RenderedPage {
  return openShipping({
    ...options,
    api: (api) => {
      api.get(AVAIL, [MAERSK, MSC]);
      api.post(AVAIL, { id: 3 });
      api.patch(`${AVAIL}/:id`, { success: true });
      api.delete(`${AVAIL}/:id`, { success: true });
      options.api?.(api);
    },
  });
}

describe("Container availability", () => {
  it("lists active rows and keeps archived ones apart", async () => {
    const page = openAvailability();
    const row = await screen.findByTestId("row-avail-1");
    expect(row).toHaveTextContent("2026-12-10Maersk4Ask for 40ft—");
    expect(screen.getByTestId("button-toggle-availability")).toHaveTextContent("Container Availability(1)");
    expect(screen.queryByTestId("row-archived-avail-2")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-archived-availability"));
    expect(await screen.findByTestId("row-archived-avail-2")).toHaveTextContent("2026-12-10MSC1——");
    await page.user.click(screen.getByTestId("button-toggle-availability"));
    expect(screen.queryByTestId("row-avail-1")).not.toBeInTheDocument();
  });

  it("adds a row only once it has a date and a shipping company", async () => {
    const page = openAvailability();
    await page.user.click(await screen.findByTestId("button-add-availability"));
    const save = screen.getByTestId("button-new-avail-save");
    expect(save).toBeDisabled();
    await page.user.type(screen.getByTestId("input-new-avail-company"), "  CMA CGM {Enter}");
    expect(page.api.callsTo("POST", AVAIL)).toEqual([]);

    fireEvent.change(screen.getByTestId("input-new-avail-date"), { target: { value: "2026-12-20" } });
    await page.user.type(screen.getByTestId("input-new-avail-count"), "3");
    await page.user.type(screen.getByTestId("input-new-avail-note"), "   ");
    await page.user.type(screen.getByTestId("input-new-avail-details"), "Reefer only");
    await page.user.click(save);
    expect(await screen.findByText("Row added")).toBeInTheDocument();
    expect(page.sent("POST", AVAIL)).toEqual([
      { date: "2026-12-20", shippingCompany: "CMA CGM", availableContainers: 3, note: null, details: "Reefer only" },
    ]);
    expect(screen.queryByTestId("input-new-avail-company")).not.toBeInTheDocument();
  });

  it("drops a new row on Escape or Cancel", async () => {
    const page = openAvailability();
    await page.user.click(await screen.findByTestId("button-add-availability"));
    await page.user.type(screen.getByTestId("input-new-avail-company"), "Hapag{Escape}");
    expect(screen.queryByTestId("input-new-avail-company")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-availability"));
    expect(screen.getByTestId("input-new-avail-company")).toHaveValue("");
    await page.user.click(screen.getByTestId("button-new-avail-cancel"));
    expect(page.writes().filter((w) => w.path.startsWith(AVAIL))).toEqual([]);
  });

  it("edits a row in place, with Enter or the save button", async () => {
    const page = openAvailability();
    await page.user.click(await screen.findByTestId("row-avail-1"));
    const count = screen.getByTestId("input-avail-count-1");
    await page.user.clear(count);
    await page.user.type(count, "6{Enter}");
    expect(await screen.findByText("Row saved")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("row-avail-1"));
    await page.user.clear(screen.getByTestId("input-avail-note-1"));
    await page.user.type(screen.getByTestId("input-avail-details-1"), "Gate 4");
    await page.user.clear(screen.getByTestId("input-avail-company-1"));
    await page.user.type(screen.getByTestId("input-avail-company-1"), "Maersk Line");
    fireEvent.change(screen.getByTestId("input-avail-date-1"), { target: { value: "2026-12-11" } });
    await page.user.click(screen.getByTestId("button-avail-save-1"));
    expect(await screen.findAllByText("Row saved")).not.toHaveLength(0);

    await page.user.click(screen.getByTestId("row-avail-1"));
    await page.user.click(screen.getByTestId("input-avail-note-1"));
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("row-avail-1"));
    await page.user.click(screen.getByTestId("button-avail-cancel-1"));
    expect(page.sent("PATCH", `${AVAIL}/1`)).toEqual([
      { date: "2026-12-10", shippingCompany: "Maersk", availableContainers: 6, note: "Ask for 40ft", details: null },
      { date: "2026-12-11", shippingCompany: "Maersk Line", availableContainers: 4, note: null, details: "Gate 4" },
    ]);
  });

  it("archives, restores and deletes rows", async () => {
    const page = openAvailability({ confirmHost: true });
    await page.user.click(await screen.findByTestId("button-avail-archive-1"));
    expect(await screen.findByText("Availability row archived")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-avail-delete-1"));
    expect(page.api.callsTo("DELETE", `${AVAIL}/1`)).toHaveLength(0);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Row deleted")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-archived-availability"));
    const archived = await screen.findByTestId("row-archived-avail-2");
    await page.user.click(within(archived).getByRole("button", { name: /Restore/ }));
    expect(await screen.findByText("Availability row restored")).toBeInTheDocument();
    await page.user.click(within(archived).getByRole("button", { name: "Delete" }));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    await waitFor(() => expect(page.api.callsTo("DELETE", `${AVAIL}/2`)).toHaveLength(1));

    expect(page.sent("PATCH", `${AVAIL}/1`)).toEqual([{ isArchived: true }]);
    expect(page.sent("PATCH", `${AVAIL}/2`)).toEqual([{ isArchived: false }]);
    expect(page.api.callsTo("DELETE", `${AVAIL}/1`)).toHaveLength(1);
    expect(page.api.callsTo("DELETE", `${AVAIL}/2`)).toHaveLength(1);
  });

  it("reports refused changes", async () => {
    const page = openAvailability({
      confirmHost: true,
      api: (api) => {
        api.patch(`${AVAIL}/:id`, respond(400, { message: "Row is locked" }));
        api.delete(`${AVAIL}/:id`, respond(400, { message: "Row is locked" }));
        api.post(AVAIL, respond(400, { message: "Duplicate row" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-avail-archive-1"));
    expect(await screen.findByText("Failed to update archive")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-avail-delete-1"));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Failed to delete")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("row-avail-1"));
    await page.user.click(screen.getByTestId("button-avail-save-1"));
    expect(await screen.findByText("Failed to save")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-availability"));
    fireEvent.change(screen.getByTestId("input-new-avail-date"), { target: { value: "2026-12-20" } });
    await page.user.type(screen.getByTestId("input-new-avail-company"), "MSC{Enter}");
    expect(await screen.findByText("Failed to add")).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    openAvailability({ api: (api) => api.get(AVAIL, []) });
    const toggle = await screen.findByTestId("button-toggle-availability");
    const section = toggle.closest("div.rounded-md") as HTMLElement;
    expect(await within(section).findByText('No active rows. Click "Add Row" to start.')).toBeInTheDocument();
    expect(toggle).toHaveTextContent("Container Availability(0)");
  });

  it("shows rows without editing to View Only users", async () => {
    const page = openAvailability({ role: "View Only" });
    await page.user.click(await screen.findByTestId("row-avail-1"));
    expect(screen.queryByTestId("input-avail-count-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-add-availability")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-avail-archive-1")).not.toBeInTheDocument();
    expect(page.writes().filter((w) => w.path.startsWith(AVAIL))).toEqual([]);
  });
});
