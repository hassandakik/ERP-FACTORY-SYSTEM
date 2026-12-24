/** Container Tracking for a Supplier Partner: partner and imported containers together, cancelling and exports. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import ContainersPage from "@/pages/containers-page/ContainersPage";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { fill, menu } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { sheetText } from "../workbookSheet";

const partner = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  containerNumber: `SPCU${id}`,
  invoiceNumber: `INV-${id}`,
  invoiceDate: "2026-11-05",
  supplierName: "Golden Coast",
  status: "open",
  invoiceTotalUsd: "950",
  discountPct: "10",
  freightEstimateUsd: "50",
  totalQty: 10,
  lines: [{ id: 1, description: "Cotton", articleCode: "A1", qty: "10", unitRateUsd: "100" }],
  ...over,
});

const imported = {
  id: 7,
  containerNumber: "MSKU7",
  supplierId: 4,
  status: "OTW",
  importDate: "2026-11-20",
  grandTotal: "500",
};

const open = (options: RenderPageOptions = {}) =>
  renderPage(<ContainersPage />, {
    role: "Admin",
    route: "/containers",
    company: { companyType: "supplier_partner" },
    ...options,
    api: (api) => {
      api.get("/api/containers/active", [imported]);
      api.get("/api/sp/containers", [
        partner(1),
        partner(2, { status: "offloaded" }),
        partner(3, { status: "cancelled", containerNumber: null }),
      ]);
      api.get("/api/suppliers", [{ id: 4, legalName: "Atlas" }]);
      api.get("/api/my-erp-pages", { hiddenErpCostFields: [] });
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });

const shown = () => screen.queryAllByTestId(/^row-sp-container-/).map((row) => row.dataset.testid);

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  window.history.replaceState(null, "", "/containers");
  files = captureDownloads();
});
afterEach(() => files.restore());

describe("the partner list", () => {
  it("counts and values what is not cancelled, and opens the right record", async () => {
    const page = open();
    const summary = await screen.findByTestId("sp-container-summary");
    expect(summary).toHaveTextContent(/3Containers.*2OTW.*1Offloaded.*2,400/);
    const cancelled = screen.getByTestId("row-sp-container-3");
    expect(cancelled).toHaveTextContent("Cancelled");
    await page.user.click(cancelled);
    expect(page.path()).toBe("/containers");
    await page.user.click(screen.getByTestId("row-sp-container-7"));
    expect(page.path()).toContain("/containers/7");
  });

  it("narrows by status, supplier and text", async () => {
    const page = open();
    await screen.findByTestId("row-sp-container-1");
    await page.user.click(screen.getByTestId("button-status-offloaded"));
    expect(shown()).toEqual(["row-sp-container-2"]);
    await page.user.click(screen.getByTestId("button-status-otw"));
    expect(shown()).toEqual(["row-sp-container-1", "row-sp-container-7"]);
    await page.user.click(screen.getByTestId("select-supplier-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Atlas" }));
    expect(shown()).toEqual(["row-sp-container-7"]);
    fill("input-search-container", "zzz");
    expect(await screen.findByText("No containers match your search.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(shown()).toHaveLength(4));
  });

  it("shows why it did not load, and tries again", async () => {
    const page = open({ api: (api) => api.get("/api/sp/containers", respond(403, { message: "No partner access" })) });
    expect(await screen.findByText("No partner access", {}, { timeout: 8000 })).toBeInTheDocument();
    page.api.get("/api/sp/containers", []);
    await page.user.click(screen.getByRole("button", { name: "Retry loading containers" }));
    expect(await screen.findByTestId("row-sp-container-7")).toBeInTheDocument();
  });
});

describe("cancelling a container", () => {
  const url = "/api/sp/containers/1/cancel";

  it("asks first, then sends the confirmation, and says what was reversed", async () => {
    const page = open({ api: (api) => api.post(url, { cancellationVoucherId: 88 }) });
    await page.user.click(await screen.findByTestId("button-cancel-sp-container-1"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("SPCU1")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Keep container" }));
    expect(page.sent("POST", url)).toEqual([]);
    await page.user.click(screen.getByTestId("button-cancel-sp-container-1"));
    await page.user.click(await screen.findByTestId("confirm-cancel-sp-container"));
    expect(await screen.findByText("Goods OTW was reversed with voucher #88.")).toBeInTheDocument();
    expect(page.sent("POST", url)).toEqual([
      expect.objectContaining({
        confirmation: "CANCEL SP CONTAINER",
        reason: "Cancel open Supplier Partner container from Container Tracking",
        clientRequestId: expect.stringMatching(/^sp-container-cancel:.+/),
      }),
    ]);
  });

  it("keeps the question open when it was refused", async () => {
    const page = open({ api: (api) => api.post(url, respond(409, { message: "Stock already moved" })) });
    await page.user.click(await screen.findByTestId("button-cancel-sp-container-1"));
    await page.user.click(await screen.findByTestId("confirm-cancel-sp-container"));
    expect(await screen.findByText("Stock already moved")).toBeInTheDocument();
    expect(screen.getByTestId("confirm-cancel-sp-container")).toBeInTheDocument();
  });

  it("is offered to administrators, for open partner containers only", async () => {
    open({ role: "Manager" });
    await screen.findByTestId("row-sp-container-1");
    expect(screen.queryByTestId("button-cancel-sp-container-1")).toBeNull();
  });
});

describe("exports", () => {
  it("writes container and invoice numbers in their own columns, and every line with its charges", async () => {
    const page = open({
      api: (api) =>
        api.get("/api/containers/7", {
          pos: [{ items: [{ itemName: "Shoes", quantity: "5", rate: "100", lineTotal: "500" }] }],
        }),
    });
    await screen.findByTestId("row-sp-container-1");
    await menu(page, "button-export-dropdown", "button-export-all-full");
    await waitFor(() => expect(files.files).toHaveLength(1), { timeout: 15_000 });
    const list = await sheetText(files.files[0].blob, "Containers");
    expect(list.find((row) => row.includes("SPCU1"))).toMatch(/^SPCU1 \| INV-1 \| Golden Coast \| Open \/ OTW/);
    expect(list.find((row) => row.includes("MSKU7"))).toMatch(/^MSKU7 \| {2}\| Atlas \| On The Way/);
    const lines = await sheetText(files.files[0].blob, "Line Items");
    expect(lines.find((row) => /^SPCU1 .*Cotton/.test(row))).toMatch(/Cotton \| 10 \| 90 \| 900$/);
    expect(lines.find((row) => /^SPCU1 .*Freight/i.test(row))).toMatch(/50 \| 50$/);
    expect(lines.find((row) => row.startsWith("MSKU7"))).toMatch(/Shoes \| 5 \| 100 \| 500$/);
  }, 30_000);

  it("makes no file when one container cannot be read", async () => {
    const page = open({ api: (api) => api.get("/api/containers/7", respond(500, {})) });
    await screen.findByTestId("row-sp-container-1");
    await menu(page, "button-export-dropdown", "button-export-all-full");
    expect(await screen.findByText("Cannot export ERP container MSKU7")).toBeInTheDocument();
    expect(files.files).toEqual([]);
  });
});
