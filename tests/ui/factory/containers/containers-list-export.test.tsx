/** Factory Containers — the list's Excel export, its order, status badges and dismissed confirmations. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { captureDownloads, workbookRows } from "../downloads";
import { ATLAS_PENDING, container, expandAtlas, OFFLOADED, openContainers, pick } from "./containerFixtures";

const PARTIAL = container({
  ...OFFLOADED,
  id: 5,
  containerNumber: "OOLU-20",
  status: "PARTIALLY_RECEIVED",
  totalKg: "0",
});

describe("Factory containers list output", () => {
  it("exports the listed containers with their value and status", async () => {
    const saved = captureDownloads();
    const page = openContainers({
      containers: [ATLAS_PENDING, PARTIAL],
      api: (api) =>
        api.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Test Company",
        }),
    });
    await expandAtlas(page);
    await page.user.click(screen.getByTestId("button-export-factory-containers"));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 60_000 });
    const rows = await workbookRows(saved[0]);
    expect(rows).toContainEqual(["Atlas Textiles", "MSKU-001", "USD 300", 20000, "USD", 11200, "Pending"]);
    expect(rows).toContainEqual(["Atlas Textiles", "OOLU-20", null, null, "USD", null, "Partially Offloaded"]);
  }, 90_000);

  it("orders the offloaded containers by number, not by text", async () => {
    const page = openContainers({
      containers: [
        container({ ...OFFLOADED, id: 6, containerNumber: "OOLU-100" }),
        container({ ...OFFLOADED, id: 7, containerNumber: "OOLU-9" }),
      ],
    });
    await expandAtlas(page);
    await pick(page, screen.getByTestId("select-filter-status"), "Offloaded");
    const numbers = screen.getAllByTestId(/^button-view-container-/).map((button) => button.textContent);
    expect(numbers).toEqual(["OOLU-9", "OOLU-100"]);
  });

  it("offers post-offload charges for a partly received container", async () => {
    const page = openContainers({ containers: [PARTIAL] });
    await expandAtlas(page);
    expect(screen.getByText("Partially Offloaded")).toBeInTheDocument();
    expect(screen.getByTestId("button-post-offload-charges-5")).toBeEnabled();
    expect(screen.queryByTestId("button-offload-container-5")).toBeNull();
    // Collapsing the supplier hides its rows again.
    await page.user.click(screen.getByTestId("row-supplier-group-Atlas Textiles"));
    expect(screen.queryByTestId("row-factory-container-5")).toBeNull();
  });

  it.each([
    ["Delete Container?", "button-delete-container-4"],
    ["Reverse Offload", "button-reverse-offload-4"],
    ["Post-Offload Charges", "button-post-offload-charges-4"],
  ])("closes %s with Escape and sends nothing", async (title, button) => {
    const page = openContainers();
    await expandAtlas(page);
    await page.user.click(screen.getByTestId(button));
    await screen.findByRole("dialog", { name: title });
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("closes the bulk delete with Escape and keeps the selection", async () => {
    const page = openContainers();
    await expandAtlas(page);
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await page.user.click(screen.getByTestId("button-delete-selected"));
    await screen.findByRole("dialog", { name: "Delete 4 Containers?" });
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("(4)");
    expect(page.writes()).toEqual([]);
  });
});
