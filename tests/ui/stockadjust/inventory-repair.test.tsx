/**
 * Inventory Repair: the audit preview and its summary numbers, applying the
 * fixes only after confirmation, the value-repair preview and finalize
 * requests, failures, and the read-only role notice.
 */
import { screen, waitFor, within } from "@testing-library/react";
import InventoryRepair from "@/pages/inventory-repair/InventoryRepair";
import { ReadOnlyRoleRouteGate } from "@/components/ReadOnlyRoleRouteGate";
import { apiError } from "@shared/i18n/serverMessages";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const DISCREPANCIES = [
  {
    locationId: 3,
    stockItemId: 11,
    locationName: "Warehouse",
    stockItemName: "Cotton Bale",
    stockItemCode: "COT",
    currentQty: 40,
    expectedQty: 42.5,
    difference: 2.5,
    currentValue: 500,
    expectedValue: 531.25,
  },
  {
    locationId: 4,
    stockItemId: 12,
    locationName: "Annex Shop",
    stockItemName: "Denim Roll",
    stockItemCode: "DEN",
    currentQty: 8,
    expectedQty: 6,
    difference: -2,
    currentValue: 240,
    expectedValue: 180,
  },
];

function rebuild(dryRun: boolean, discrepancies = DISCREPANCIES) {
  return {
    success: true,
    dryRun,
    staleFlagsFound: 1,
    staleFlagsFixed: dryRun ? 0 : 1,
    totalInventoryRecords: 120,
    discrepanciesFound: discrepancies.length,
    fixesApplied: dryRun ? 0 : discrepancies.length,
    discrepancies,
    warnings: [],
  };
}

const VALUE_ROWS = [
  {
    id: 501,
    locationId: 3,
    locationName: "Warehouse",
    stockItemId: 13,
    stockItemName: "Wool Pack",
    quantity: 0,
    oldRate: -4,
    oldValue: 120,
    newRate: 0,
    newValue: 0,
    reason: "Value on zero quantity",
  },
];

function openRepair(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<InventoryRepair />, {
    route: "/inventory-repair",
    ...options,
    api: (api) => {
      api.post("/api/admin/rebuild-inventory", ({ body }) => rebuild((body as { dryRun: boolean }).dryRun));
      api.get("/api/admin/repair-inventory-values/preview", { rows: VALUE_ROWS });
      api.post("/api/admin/repair-inventory-values", { message: "Repaired 1 inventory row." });
      options.api?.(api);
    },
  });
}

describe("Inventory repair audit", () => {
  it("previews discrepancies and shows the summary numbers", async () => {
    const page = openRepair();
    expect(screen.getByTestId("button-apply-fixes")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-preview-discrepancies"));

    expect(await screen.findByTestId("text-total-records")).toHaveTextContent("120");
    expect(page.sent("POST", "/api/admin/rebuild-inventory")).toEqual([{ dryRun: true }]);
    expect(screen.getByTestId("text-discrepancies-count")).toHaveTextContent("2");
    expect(screen.getByTestId("text-stale-flags")).toHaveTextContent("1");
    expect(screen.getByTestId("text-fixes-applied")).toHaveTextContent("0");
    expect(screen.getByText("Found 2 discrepancies across 120 inventory records.")).toBeInTheDocument();
    expect(screen.getByText("Discrepancies")).toBeInTheDocument();

    const first = within(screen.getByTestId("row-discrepancy-0"));
    expect(first.getByTestId("text-current-qty-0")).toHaveTextContent("40.000");
    expect(first.getByTestId("text-expected-qty-0")).toHaveTextContent("42.500");
    expect(first.getByTestId("text-difference-0")).toHaveTextContent("+2.500");
    expect(first.getByTestId("text-expected-value-0")).toHaveTextContent("531.25");
    expect(screen.getByTestId("text-difference-1")).toHaveTextContent("-2.000");
    expect(screen.getByTestId("text-current-value-1")).toHaveTextContent("240.00");
  });

  it("applies the fixes only after confirming", async () => {
    const page = openRepair();
    await page.user.click(screen.getByTestId("button-preview-discrepancies"));
    await screen.findByTestId("text-total-records");

    await page.user.click(screen.getByTestId("button-apply-fixes"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("This will update 2 inventory records");
    expect(dialog).toHaveTextContent("Additionally, 1 stale transfer flags will be corrected");
    await page.user.click(within(dialog).getByTestId("button-cancel-fix"));
    expect(page.sent("POST", "/api/admin/rebuild-inventory")).toEqual([{ dryRun: true }]);

    await page.user.click(screen.getByTestId("button-apply-fixes"));
    await page.user.click(await screen.findByTestId("button-confirm-fix"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/admin/rebuild-inventory")).toEqual([{ dryRun: true }, { dryRun: false }])
    );
    await waitFor(() => expect(screen.getByTestId("text-fixes-applied")).toHaveTextContent("2"));
    expect(
      screen.getByText("Successfully applied 2 inventory corrections and fixed 1 stale transfer flags.")
    ).toBeInTheDocument();
    expect(screen.getByText("Corrections Made")).toBeInTheDocument();
    expect(screen.getByText("Applied 2 fixes. Inventory has been corrected.")).toBeInTheDocument();
  });

  it("says when nothing needs fixing and keeps Apply off", async () => {
    const page = openRepair({
      api: (api) => api.post("/api/admin/rebuild-inventory", rebuild(true, [])),
    });
    await page.user.click(screen.getByTestId("button-preview-discrepancies"));
    expect(await screen.findByTestId("text-no-discrepancies")).toHaveTextContent("No discrepancies found");
    expect(screen.getByTestId("button-apply-fixes")).toBeDisabled();
  });

  it("shows why the audit failed", async () => {
    const page = openRepair({
      api: (api) => api.post("/api/admin/rebuild-inventory", respond(500, { message: "Replay timed out" })),
    });
    await page.user.click(screen.getByTestId("button-preview-discrepancies"));
    expect(await screen.findByText("Repair failed")).toBeInTheDocument();
    expect(screen.getByText(/Replay timed out/)).toBeInTheDocument();
    expect(screen.queryByTestId("text-total-records")).toBeNull();
  });
});

describe("Inventory value repair", () => {
  it("previews corrupted rows and finalizes the repair after confirming", async () => {
    const page = openRepair();
    expect(screen.getByTestId("button-finalize-value-repair")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-preview-value-repair"));

    expect(await screen.findByTestId("text-vr-item-0")).toHaveTextContent("Wool Pack");
    expect(screen.getByTestId("text-vr-qty-0")).toHaveTextContent("0.000");
    expect(screen.getByTestId("text-vr-old-rate-0")).toHaveTextContent("-4.00");
    expect(screen.getByTestId("text-vr-old-value-0")).toHaveTextContent("120.00");
    expect(screen.getByTestId("text-vr-new-value-0")).toHaveTextContent("0.00");
    expect(screen.getByText("Found 1 corrupted inventory value row(s).")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-finalize-value-repair"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("This will update 1 inventory row(s)");
    await page.user.click(screen.getByTestId("button-confirm-value-repair"));
    await waitFor(() => expect(page.sent("POST", "/api/admin/repair-inventory-values")).toEqual([{}]));
    expect(await screen.findByText("Repaired 1 inventory row.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("row-value-repair-0")).toBeNull());
    expect(screen.getByTestId("button-finalize-value-repair")).toBeDisabled();
  });

  it("says how many balances the repair had to leave alone", async () => {
    const page = openRepair();
    page.api.post("/api/admin/repair-inventory-values", {
      message: "Repaired 1 inventory row.",
      failure: apiError("STOCK_REPAIR_INCOMPLETE", { count: 2 }),
    });
    await page.user.click(screen.getByTestId("button-preview-value-repair"));
    await screen.findByTestId("text-vr-item-0");
    await page.user.click(screen.getByTestId("button-finalize-value-repair"));
    await page.user.click(await screen.findByTestId("button-confirm-value-repair"));
    expect(
      await screen.findByText(
        "Repaired 1 inventory row. Stock balances that could not be repaired: 2. They were not changed."
      )
    ).toBeInTheDocument();
  });

  it("says when no rows are corrupted", async () => {
    const page = openRepair({
      api: (api) => api.get("/api/admin/repair-inventory-values/preview", { rows: [] }),
    });
    await page.user.click(screen.getByTestId("button-preview-value-repair"));
    expect(await screen.findByTestId("text-no-corrupted-rows")).toBeInTheDocument();
    expect(screen.getByTestId("button-finalize-value-repair")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("reports preview and finalize failures", async () => {
    const page = openRepair({
      api: (api) => api.post("/api/admin/repair-inventory-values", respond(500, { message: "Rows locked" })),
    });
    page.api.get("/api/admin/repair-inventory-values/preview", respond(500, { message: "Scan failed" }));
    await page.user.click(screen.getByTestId("button-preview-value-repair"));
    expect(await screen.findByText("Preview failed")).toBeInTheDocument();
    expect(screen.getByTestId("button-preview-value-repair")).toBeEnabled();

    page.api.get("/api/admin/repair-inventory-values/preview", { rows: VALUE_ROWS });
    await page.user.click(screen.getByTestId("button-preview-value-repair"));
    await screen.findByTestId("text-vr-item-0");
    await page.user.click(screen.getByTestId("button-finalize-value-repair"));
    await page.user.click(await screen.findByTestId("button-confirm-value-repair"));
    expect(await screen.findByText(/Rows locked/)).toBeInTheDocument();
    // The previewed rows stay so the user can try again.
    expect(screen.getByTestId("text-vr-item-0")).toBeInTheDocument();
    expect(screen.getByTestId("button-finalize-value-repair")).toBeEnabled();
  });
});

describe("Inventory repair for read-only roles", () => {
  it.each(["View Only", "Create Only"])("explains instead of offering repairs to %s", (role) => {
    const page = renderPage(
      <ReadOnlyRoleRouteGate role={role}>
        <InventoryRepair />
      </ReadOnlyRoleRouteGate>,
      { route: "/inventory-repair", role }
    );
    expect(screen.getByTestId("read-only-role-route-notice")).toHaveTextContent("This page changes existing records.");
    expect(screen.queryByTestId("button-preview-discrepancies")).toBeNull();
    expect(screen.queryByTestId("button-preview-value-repair")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
