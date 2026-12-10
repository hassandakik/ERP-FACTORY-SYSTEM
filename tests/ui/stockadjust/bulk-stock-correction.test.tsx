/**
 * Bulk Stock Correction: pasted stock history is matched to the original
 * production vouchers, the removal quantities are checked on screen, and only
 * a confirmed, reasoned correction is applied with the exact selections.
 */
import ExcelJS from "exceljs";
import { screen, waitFor } from "@testing-library/react";
import BulkStockCorrection from "@/pages/bulk-stock-correction/BulkStockCorrection";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const TOKEN = "a".repeat(64);
const HEADER = "Date\tStock In\tLocation\tItem Name\tQty Produced\tQty to Remove";
const PASTE = [
  HEADER,
  "11/02/2026\tStock In\tWarehouse\tCotton Bale\t10\t4",
  "2026-11-03\tStock In\tWarehouse\tDenim Roll\t5\t",
].join("\n");
const COTTON_MATCH = {
  voucherId: 70,
  voucherNumber: "PROD-70",
  lineId: 701,
  itemCode: "COT",
  token: TOKEN,
  produced: 10,
};
const PREVIEW = {
  rows: [
    { match: COTTON_MATCH, message: "Matched" },
    { match: null, message: "No matching voucher" },
  ],
};

function openCorrection(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<BulkStockCorrection />, {
    route: "/bulk-stock-correction",
    ...options,
    api: (api) => {
      api.post("/api/stock-adjustments/bulk-correction/preview", PREVIEW);
      api.post("/api/stock-adjustments/bulk-correction/apply", { vouchers: 1, lines: 1, removed: 4 });
      options.api?.(api);
    },
  });
}

async function loadPaste(page: RenderedPage, text = PASTE): Promise<void> {
  await page.user.click(screen.getByLabelText("Paste stock history or import Excel"));
  await page.user.paste(text);
  await page.user.click(screen.getByRole("button", { name: "Load pasted rows" }));
}

async function preview(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByRole("button", { name: "Find original vouchers" }));
  await screen.findByText("PROD-70");
}

async function confirmWithReason(page: RenderedPage, reason = "Double entry"): Promise<void> {
  await page.user.type(screen.getByLabelText("Correction reason (required)"), reason);
  await page.user.click(screen.getByRole("checkbox"));
}

const applyButton = () => screen.getByRole("button", { name: "Apply stock corrections" });

describe("Bulk stock correction", () => {
  it("only works inside an ERP company", () => {
    const page = openCorrection({ company: { companyType: "factory" } });
    expect(screen.getByText("Select an ERP company.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load pasted rows" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("loads pasted rows and previews them with the exact request", async () => {
    const page = openCorrection();
    expect(screen.getByRole("button", { name: "Load pasted rows" })).toBeDisabled();
    await loadPaste(page);
    // Nothing counts toward the removal until it is matched to a voucher.
    expect(screen.getByText("2 rows · 0 matched · 0 units to remove")).toBeInTheDocument();
    expect(screen.getAllByText("Not previewed")).toHaveLength(2);

    await preview(page);
    expect(page.sent("POST", "/api/stock-adjustments/bulk-correction/preview")).toEqual([
      {
        companyId: 1,
        rows: [
          { date: "2026-11-02", location: "Warehouse", name: "Cotton Bale", produced: 10 },
          { date: "2026-11-03", location: "Warehouse", name: "Denim Roll", produced: 5 },
        ],
      },
    ]);
    expect(screen.getByText("No matching voucher")).toBeInTheDocument();
    expect(screen.getByText("2 rows · 1 matched · 4 units to remove")).toBeInTheDocument();
    // Remaining = produced − removal: 10 − 4 and 5 − nothing.
    expect(screen.getByRole("cell", { name: "6" })).toBeInTheDocument();
    expect(screen.getAllByRole("cell", { name: "5" })).toHaveLength(2);
  });

  it("applies a confirmed correction with the exact selections and shows the receipt", async () => {
    const page = openCorrection();
    await loadPaste(page);
    await preview(page);
    expect(applyButton()).toBeDisabled();
    await confirmWithReason(page);
    expect(applyButton()).toBeEnabled();
    await page.user.click(applyButton());

    await waitFor(() => expect(page.sent("POST", "/api/stock-adjustments/bulk-correction/apply")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-adjustments/bulk-correction/apply")[0]).toEqual({
      companyId: 1,
      reason: "Double entry",
      confirm: true,
      selections: [{ voucherId: 70, lineId: 701, token: TOKEN, remove: 4 }],
    });
    expect(await screen.findByText(/Completed: 4 units removed from 1 lines in 1 vouchers\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find original vouchers" })).toBeDisabled();
  });

  it("sets every matched row to full removal", async () => {
    const page = openCorrection();
    await loadPaste(page);
    await preview(page);
    await page.user.click(screen.getByRole("button", { name: "Set matched rows to full removal" }));
    expect(screen.getByLabelText("Quantity to remove row 1")).toHaveValue("10");
    expect(screen.getByText("2 rows · 1 matched · 10 units to remove")).toBeInTheDocument();
  });

  it("refuses removals above the produced quantity or on unmatched rows, sending nothing", async () => {
    const page = openCorrection();
    await loadPaste(page);
    await preview(page);
    const first = screen.getByLabelText("Quantity to remove row 1");
    await page.user.clear(first);
    await page.user.type(first, "12");
    expect(screen.getByRole("cell", { name: "Invalid" })).toBeInTheDocument();
    const message = "Every nonzero removal must be within the produced quantity and matched to an original voucher.";
    expect(screen.getByText(message)).toBeInTheDocument();

    await page.user.clear(first);
    await page.user.type(first, "3");
    await page.user.type(screen.getByLabelText("Quantity to remove row 2"), "1");
    expect(screen.getByText(message)).toBeInTheDocument();
    await confirmWithReason(page);
    expect(applyButton()).toBeDisabled();
    // A reason under three characters keeps Apply off as well.
    await page.user.clear(screen.getByLabelText("Quantity to remove row 2"));
    await page.user.clear(screen.getByLabelText("Correction reason (required)"));
    await page.user.type(screen.getByLabelText("Correction reason (required)"), "ok");
    await page.user.click(screen.getByRole("checkbox"));
    expect(applyButton()).toBeDisabled();
    expect(page.sent("POST", "/api/stock-adjustments/bulk-correction/apply")).toEqual([]);
  });

  it("flags two rows that would correct the same original line", async () => {
    const duplicate = [
      HEADER,
      "11/02/2026\tStock In\tWarehouse\tCotton Bale\t10\t4",
      "11/02/2026\tStock In\tWarehouse\tCotton Bale\t10\t2",
    ];
    const page = openCorrection({
      api: (api) =>
        api.post("/api/stock-adjustments/bulk-correction/preview", {
          rows: [
            { match: COTTON_MATCH, message: "" },
            { match: COTTON_MATCH, message: "" },
          ],
        }),
    });
    await loadPaste(page, duplicate.join("\n"));
    await page.user.click(screen.getByRole("button", { name: "Find original vouchers" }));
    expect(await screen.findByText(/Duplicate original line selected/)).toBeInTheDocument();
    await confirmWithReason(page);
    expect(applyButton()).toBeDisabled();
  });

  it("explains a malformed paste and an incomplete preview", async () => {
    const page = openCorrection({
      api: (api) => api.post("/api/stock-adjustments/bulk-correction/preview", { rows: [] }),
    });
    await loadPaste(page, "13/45/2026\tWarehouse\tCotton\t10");
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid row 1. Expected date (MM/DD/YYYY)");

    await page.user.clear(screen.getByLabelText("Paste stock history or import Excel"));
    await loadPaste(page, "2026-11-02|Warehouse|Cotton Bale|10|1");
    await page.user.click(screen.getByRole("button", { name: "Find original vouchers" }));
    expect(await screen.findByText("Incomplete preview. Try again.")).toBeInTheDocument();
  });

  it("asks for a fresh preview when applying fails", async () => {
    const page = openCorrection({
      api: (api) =>
        api.post(
          "/api/stock-adjustments/bulk-correction/apply",
          respond(409, { message: "Voucher changed since preview" })
        ),
    });
    await loadPaste(page);
    await preview(page);
    await confirmWithReason(page);
    await page.user.click(applyButton());
    expect(
      await screen.findByText(/Voucher changed since preview.*Run a fresh preview before retrying\./)
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not previewed")).toHaveLength(2);
  });

  it("shows the server refusal to a user who may not correct stock", async () => {
    const page = openCorrection({
      role: "View Only",
      api: (api) => api.post("/api/stock-adjustments/bulk-correction/preview", respond(403, { message: "Forbidden" })),
    });
    await loadPaste(page);
    await page.user.click(screen.getByRole("button", { name: "Find original vouchers" }));
    expect(await screen.findByText("Forbidden", { selector: "p[role=alert]", exact: false })).toBeInTheDocument();
    expect(page.sent("POST", "/api/stock-adjustments/bulk-correction/apply")).toEqual([]);
  });

  it("imports rows from an Excel workbook", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Stock");
    sheet.addRow(["Date", "Location", "Item Name", "Qty Produced", "Qty to Remove"]);
    sheet.addRow(["2026-11-05", "Warehouse", "Wool Pack", 7, 2]);
    const buffer = await workbook.xlsx.writeBuffer();
    const file = new File([buffer], "history.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const page = openCorrection();
    await page.user.upload(screen.getByLabelText("Import Excel or CSV"), file);
    expect(await screen.findByText("1 rows · 0 matched · 0 units to remove")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Wool Pack" })).toBeInTheDocument();
  });
});
