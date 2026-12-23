/** Stock import, on-the-way name reconcile and offload charge repair on the Data Tools page. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { DataToolsTab } from "@/pages/settings/DataToolsTab";
import { OffloadChargeRepairCard } from "@/pages/settings/datatoolstab/components/OffloadChargeRepairCard";
import { ReconcileOTWNamesCard } from "@/pages/settings/datatoolstab/components/ReconcileOTWNamesCard";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { workbookFile } from "./workbooks";

describe("stock import", () => {
  const IMPORT = "/api/locations/11/import-inventory";
  const HEADER = ["Item_barcode", "stockGroupCode", "quantity", "rate", "value"];

  async function open(rows: unknown[][], api?: RenderPageOptions["api"]) {
    const page = renderPage(<DataToolsTab />, {
      role: "Developer",
      api: (fake) => {
        fake.get("/api/locations", [{ id: 11, name: "Main" }]);
        fake.get("/api/stock-items/light", []);
        api?.(fake);
      },
    });
    await page.user.click(await screen.findByTestId("select-location-stock-import"));
    await page.user.click(await screen.findByRole("option", { name: "Main" }));
    await page.user.click(screen.getByTestId("button-open-stock-import"));
    await page.user.upload(await screen.findByLabelText("Select Excel File"), await workbookFile(rows, "stock.xlsx"));
    return page;
  }

  it("imports the checked rows into the chosen location once", async () => {
    const page = await open([HEADER, ["BLT", "G1", -3, 2, 6]], (api) => api.post(IMPORT, { imported: 1 }));
    expect(await screen.findByText("1 records ready to import")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-submit-stock-import"));
    expect(await screen.findByText("Stock imported successfully")).toBeInTheDocument();
    expect(page.sent("POST", IMPORT)).toEqual([
      { items: [{ Item_barcode: "BLT", stockGroupCode: "G1", quantity: "-3", rate: "2", value: "6" }] },
    ]);
    expect(screen.getByTestId("button-submit-stock-import")).toBeDisabled();
  });

  it("rejects numbers it cannot read instead of importing 1,200 as 1", async () => {
    const page = await open([HEADER, ["A", "", "1,200", 2, 6], ["B", "", 5, "2,5", 6], ["C", "", 5, 2, "1,000"]]);
    expect(await screen.findByText("3 validation error(s):")).toBeInTheDocument();
    expect(screen.getByText(/Row 2: Quantity must be a non-zero number/)).toBeInTheDocument();
    expect(screen.getByText("Row 3: Rate must be >= 0")).toBeInTheDocument();
    expect(screen.getByText("Row 4: Value must be a number")).toBeInTheDocument();
    expect(screen.getByTestId("button-submit-stock-import")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it.each([
    ["Missing Required Columns", [["code"], ["A"]]],
    ["Empty File", [HEADER]],
  ])("explains a file it cannot use: %s", async (title, rows) => {
    await open(rows);
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it("keeps the file for another try when the server refuses, and drops it on close", async () => {
    const page = await open([HEADER, ["BLT", "", 1, 1, 1]], (api) =>
      api.post(IMPORT, respond(400, { message: "Barcode BLT is unknown" }))
    );
    await waitFor(() => expect(screen.getByTestId("button-submit-stock-import")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-submit-stock-import"));
    expect(await screen.findByText(/Barcode BLT is unknown/)).toBeInTheDocument();
    expect(screen.getByTestId("button-submit-stock-import")).toBeEnabled();
    await page.user.upload(screen.getByLabelText("Select Excel File"), new File(["x"], "bad.xlsx"));
    expect(await screen.findByText("Error Reading File")).toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(screen.queryByText("Selected: bad.xlsx")).toBeNull();
  });
});

describe("on-the-way name reconcile", () => {
  const PATH = "/api/stock-items/reconcile-otw-names";
  it("says how many lines were fixed, then that nothing is left", async () => {
    const answers = [
      { fixed: 4, mergesChecked: 9 },
      { fixed: 0, mergesChecked: 9 },
    ];
    const page = renderPage(<ReconcileOTWNamesCard />, { api: (api) => api.post(PATH, () => answers.shift()) });
    await page.user.click(screen.getByTestId("button-reconcile-otw-names"));
    expect(await screen.findByText("Fixed 4 line item(s) across 9 merge record(s).")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-reconcile-otw-names"));
    expect(await screen.findByText(/Nothing to fix — checked 9/)).toBeInTheDocument();
  });

  it("shows why it failed", async () => {
    const page = renderPage(<ReconcileOTWNamesCard />, {
      api: (api) => api.post(PATH, respond(403, { message: "Admins only" })),
    });
    await page.user.click(screen.getByTestId("button-reconcile-otw-names"));
    expect(await screen.findByText(/Admins only/)).toBeInTheDocument();
  });
});

describe("offload charge repair", () => {
  const PATH = "/api/admin/offload-charge-voucher-repair";
  const row = {
    offloadId: 5,
    containerNumber: "MSKU1",
    locationName: "Main",
    offloadedAt: "2026-05-01",
    prefix: "DUTY",
    stored: "100.00",
    vouchers: "140.00",
    chargeDelta: "40.00",
    oldCostPerBale: "10.00",
    newCostPerBale: "10.40",
    balesOnHand: "12.000",
  };

  it("previews the differences and re-prices only after confirming", async () => {
    const page = renderPage(<OffloadChargeRepairCard />, {
      confirmHost: true,
      api: (api) => {
        api.get(PATH, { drift: [row, { ...row, prefix: "XFER", locationName: null }] });
        api.post(PATH, { repaired: [1, 2] });
      },
    });
    expect(screen.getByTestId("button-apply-offload-charge-repair")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-preview-offload-charge-repair"));
    expect(await screen.findByText("Duties")).toBeInTheDocument();
    expect(screen.getByText("— · 2026-05-01")).toBeInTheDocument();
    expect(screen.getAllByText("10.00 → 10.40")).toHaveLength(2);

    await page.user.click(screen.getByTestId("button-apply-offload-charge-repair"));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-apply-offload-charge-repair"));
    await page.user.click(await screen.findByRole("button", { name: "Re-price" }));
    expect(await screen.findByText("Updated 2 charge(s).")).toBeInTheDocument();
    expect(page.sent("POST", PATH)).toEqual([{ offloadIds: [5, 5] }]);
  });

  it("reports nothing to repair, a failed preview and a failed repair", async () => {
    const answers = [{ drift: [] }, respond(500, { message: "Preview is down" }), { drift: [row] }];
    const page = renderPage(<OffloadChargeRepairCard />, {
      confirmHost: true,
      api: (api) => {
        api.get(PATH, () => answers.shift());
        api.post(PATH, respond(409, { message: "Voucher changed" }));
      },
    });
    const preview = screen.getByTestId("button-preview-offload-charge-repair");
    await page.user.click(preview);
    expect(await screen.findByText("Every offload already matches its vouchers.")).toBeInTheDocument();
    await page.user.click(preview);
    expect(await screen.findByText(/Preview is down/)).toBeInTheDocument();
    await page.user.click(preview);
    await screen.findByText("MSKU1");
    await page.user.click(screen.getByTestId("button-apply-offload-charge-repair"));
    await page.user.click(await screen.findByRole("button", { name: "Re-price" }));
    expect(await screen.findByText(/Voucher changed/)).toBeInTheDocument();
    expect(screen.getByText("MSKU1")).toBeInTheDocument();
  });
});
