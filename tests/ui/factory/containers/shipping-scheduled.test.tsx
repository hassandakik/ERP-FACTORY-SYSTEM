/** Scheduled containers on the shipping board: exact add, edit and delete requests, refusals and filters. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ScheduledRow } from "@/pages/factory/factoryshippingcontainers/components/ScheduledContainersTableModel";
import { respond } from "../../pageHarness";
import { openShipping, type ShippingOptions } from "./shippingFixtures";

const SCHEDULED = "/api/factory/scheduled-containers";
const MAERSK: ScheduledRow = {
  id: 1,
  date: "2026-12-10",
  shippingCompany: "Maersk",
  scheduledContainers: 3,
  note: "Morning gate",
  details: "Two trucks",
  isArchived: false,
  archivedAt: null,
};
const MSC: ScheduledRow = {
  ...MAERSK,
  id: 2,
  shippingCompany: "MSC",
  scheduledContainers: 1,
  note: null,
  details: null,
};

function openScheduled(options: ShippingOptions = {}) {
  return openShipping({
    ...options,
    api: (api) => {
      api.get(SCHEDULED, [MAERSK, MSC]);
      api.post(SCHEDULED, { id: 3 });
      api.patch(`${SCHEDULED}/:id`, { success: true });
      api.delete(`${SCHEDULED}/:id`, { success: true });
      options.api?.(api);
    },
  });
}

describe("Scheduled containers", () => {
  it("adds a row with trimmed text, and drops one that is cancelled", async () => {
    const page = openScheduled();
    await page.user.click(await screen.findByTestId("button-add-scheduled"));
    expect(screen.getByTestId("button-new-scheduled-save")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-new-scheduled-company"), "Hapag");
    await page.user.click(screen.getByTestId("button-new-scheduled-cancel"));
    await page.user.click(screen.getByTestId("button-add-scheduled"));
    expect(screen.getByTestId("input-new-scheduled-company")).toHaveValue("");
    await page.user.type(screen.getByTestId("input-new-scheduled-company"), "Hapag{Escape}");
    expect(screen.queryByTestId("input-new-scheduled-company")).toBeNull();
    await page.user.click(screen.getByTestId("button-add-scheduled"));

    fireEvent.change(screen.getByTestId("input-new-scheduled-date"), { target: { value: "2026-12-20" } });
    await page.user.type(screen.getByTestId("input-new-scheduled-company"), " CMA CGM ");
    await page.user.type(screen.getByTestId("input-new-scheduled-count"), "4");
    await page.user.type(screen.getByTestId("input-new-scheduled-note"), "  ");
    await page.user.type(screen.getByTestId("input-new-scheduled-details"), "Reefer only");
    await page.user.click(screen.getByTestId("button-new-scheduled-save"));
    expect(await screen.findByText("Row added")).toBeInTheDocument();
    expect(page.sent("POST", SCHEDULED)).toEqual([
      { date: "2026-12-20", shippingCompany: "CMA CGM", scheduledContainers: 4, note: null, details: "Reefer only" },
    ]);
  });

  it("edits every field in place, and leaves a row unchanged on Escape or Cancel", async () => {
    const page = openScheduled();
    await page.user.click(await screen.findByTestId("row-scheduled-1"));
    await page.user.type(screen.getByTestId("input-scheduled-note-1"), "x{Escape}");
    await page.user.click(screen.getByTestId("row-scheduled-1"));
    expect(screen.getByTestId("input-scheduled-note-1")).toHaveValue("Morning gate");
    await page.user.click(screen.getByTestId("button-scheduled-cancel-1"));
    expect(page.api.callsTo("PATCH", `${SCHEDULED}/1`)).toEqual([]);

    await page.user.click(screen.getByTestId("row-scheduled-1"));
    fireEvent.change(screen.getByTestId("input-scheduled-date-1"), { target: { value: "2026-12-11" } });
    const count = screen.getByTestId("input-scheduled-count-1");
    await page.user.clear(count);
    await page.user.type(count, "6");
    await page.user.clear(screen.getByTestId("input-scheduled-note-1"));
    await page.user.type(screen.getByTestId("input-scheduled-details-1"), " and a crane{Enter}");
    expect(await screen.findByText("Row saved")).toBeInTheDocument();
    expect(page.sent("PATCH", `${SCHEDULED}/1`)).toEqual([
      {
        date: "2026-12-11",
        shippingCompany: "Maersk",
        scheduledContainers: 6,
        note: null,
        details: "Two trucks and a crane",
      },
    ]);
  });

  it("explains refused changes", async () => {
    const refused = respond(400, { message: "Schedule is locked" });
    const page = openScheduled({
      api: (api) => {
        api.post(SCHEDULED, refused);
        api.patch(`${SCHEDULED}/:id`, refused);
        api.delete(`${SCHEDULED}/:id`, refused);
      },
    });
    await page.user.click(await screen.findByTestId("button-scheduled-delete-2"));
    expect(await screen.findByText("Failed to delete")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("row-scheduled-2"));
    await page.user.click(screen.getByTestId("button-scheduled-save-2"));
    expect(await screen.findByText("Failed to save")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-scheduled-cancel-2"));
    await page.user.click(screen.getByTestId("button-add-scheduled"));
    fireEvent.change(screen.getByTestId("input-new-scheduled-date"), { target: { value: "2026-12-20" } });
    await page.user.type(screen.getByTestId("input-new-scheduled-company"), "MSC{Enter}");
    expect(await screen.findByText("Failed to add")).toBeInTheDocument();
    expect(screen.getByTestId("input-new-scheduled-company")).toHaveValue("MSC");
  });

  it("filters the schedule by a column and can be folded away", async () => {
    const page = openScheduled();
    await screen.findByTestId("row-scheduled-1");
    await page.user.click(screen.getByTestId("shipping-scheduled-desktop-company"));
    const filter = await screen.findByRole("dialog", { name: "Shipping Company column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(filter).findByRole("checkbox", { name: "MSC" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByTestId("row-scheduled-1")).toBeNull());
    expect(screen.getByTestId("row-scheduled-2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-scheduled"));
    expect(screen.queryByTestId("row-scheduled-2")).toBeNull();
  });

  it("is read-only for View Only users", async () => {
    const page = openScheduled({ role: "View Only" });
    await page.user.click(await screen.findByTestId("row-scheduled-1"));
    expect(screen.queryByTestId("input-scheduled-note-1")).toBeNull();
    expect(screen.queryByTestId("button-scheduled-delete-1")).toBeNull();
    expect(screen.queryByTestId("button-add-scheduled")).toBeNull();
  });
});
