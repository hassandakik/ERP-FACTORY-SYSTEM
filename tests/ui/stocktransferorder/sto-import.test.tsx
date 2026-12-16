/**
 * Import from Excel: the uploaded sheet is matched against stock items and
 * previewed as quantity changes to the current order, then applied; the
 * template and the preview can be downloaded.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import { JEANS, SHOP, YARD, orderItem } from "./stoFixtures";
import { openOrder, orderRows, waitForOrderRows } from "./stoPage";
import type { RenderedPage } from "../pageHarness";

const downloads = vi.hoisted(() => ({ files: [] as Array<{ blob: Blob; name: string }> }));
vi.mock("@/lib/downloadBlob", () => ({
  BLOB_DOWNLOAD_GRACE_MS: 0,
  downloadBlob: (blob: Blob, name: string) => downloads.files.push({ blob, name }),
}));

const pdf = vi.hoisted(() => ({ saved: [] as string[], tables: [] as unknown[] }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    setFontSize = vi.fn();
    text = vi.fn();
    save(name: string) {
      pdf.saved.push(name);
    }
  },
}));
vi.mock("jspdf-autotable", () => ({
  default: (_doc: unknown, options: { body: unknown }) => pdf.tables.push(options.body),
}));

beforeEach(() => {
  downloads.files.length = 0;
  pdf.saved.length = 0;
  pdf.tables.length = 0;
});

async function sheetRows(blob: Blob): Promise<unknown[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await blob.arrayBuffer());
  const rows: unknown[][] = [];
  defined(workbook.getWorksheet(1), "workbook.getWorksheet(1)").eachRow((row) =>
    rows.push((row.values as unknown[]).slice(1))
  );
  return rows;
}

function openWithShirts() {
  return openOrder({
    sources: [YARD.id],
    draft: { destinationLocationId: SHOP.id, orderItems: [orderItem({ quantity: 4 })] },
  });
}

async function openImport(page: RenderedPage): Promise<HTMLElement> {
  await page.user.click(await screen.findByRole("button", { name: "Import from Excel" }));
  return screen.findByRole("dialog", { name: "Import from Excel" });
}

type Cell = string | number | null;

async function upload(page: RenderedPage, dialog: HTMLElement, rows: Cell[][]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Changes");
  rows.forEach((row) => sheet.addRow(row));
  const bytes = await workbook.xlsx.writeBuffer();
  const file = new File([bytes], "changes.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  await page.user.upload(within(dialog).getByTestId("input-import-file"), file);
}

const SHEET: Cell[][] = [
  ["Code", "Name", "Qty Change"],
  ["SH-1", "Shirts", 6],
  ["jn-1", null, 3],
  [null, "shoes", -5],
  ["ZZ-9", "Ghost", 2],
];

describe("Import from Excel", () => {
  it("previews each row's change against the order and applies it", async () => {
    const page = openWithShirts();
    await page.user.click(await screen.findByTestId("button-restore-draft"));
    await waitForOrderRows(1);
    const dialog = await openImport(page);
    await upload(page, dialog, SHEET);

    expect(await within(dialog).findByText("2 to update")).toBeInTheDocument();
    expect(within(dialog).getByText("1 to remove")).toBeInTheDocument();
    expect(within(dialog).getByText("1 unmatched")).toBeInTheDocument();
    const rows = within(dialog)
      .getAllByRole("row")
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole("cell")
          .slice(0, 4)
          .map((cell) => cell.textContent)
      );
    expect(rows).toEqual([
      ["Shirts", "4", "+6", "10"],
      ["JeansNew — from Yard", "0", "+3", "3"],
      ["ShoesWill be removed from order", "0", "-5", "0"],
      ["GhostNot found — skipped", "0", "+2", "—"],
    ]);

    await page.user.click(within(dialog).getByRole("button", { name: "Apply to Order" }));
    expect(await screen.findByText("3 items updated")).toBeInTheDocument();
    expect(orderRows()).toEqual(["ShirtsFrom: Yard | 10 bale", "JeansFrom: Yard | 3 bale"]);
    expect(screen.getByTestId("transfer-order-actions")).toHaveTextContent("2 items · 13 bales");
    expect(page.writes()).toEqual([]);
  });

  it("removes a line the sheet takes to zero", async () => {
    const page = openWithShirts();
    await page.user.click(await screen.findByTestId("button-restore-draft"));
    await waitForOrderRows(1);
    const dialog = await openImport(page);
    await upload(page, dialog, [
      ["Item Name", "Qty"],
      ["Shirts", -4],
    ]);
    expect(await within(dialog).findByText("Will be removed from order")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Apply to Order" }));
    await waitForOrderRows(0);
  });

  it("cannot apply a sheet where nothing matched, and can be cleared", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const dialog = await openImport(page);
    await upload(page, dialog, [
      ["Code", "Name", "Change"],
      ["ZZ-9", "Ghost", 2],
    ]);
    expect(await within(dialog).findByText("0 to update")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Apply to Order" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Clear" }));
    expect(within(dialog).getByText("Click or drag & drop Excel file")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Import from Excel" })).toBeNull());
  });

  it("explains a file it cannot read", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const dialog = await openImport(page);
    const file = new File(["   "], "blank.xls", { type: "application/vnd.ms-excel" });
    await page.user.upload(within(dialog).getByTestId("input-import-file"), file);
    expect(await screen.findByText("Parse Error")).toBeInTheDocument();
    expect(screen.getByText("CSV file is empty")).toBeInTheDocument();
  });

  it("reads a file dropped on the drop zone and closes with Escape", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const dialog = await openImport(page);
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Changes").addRows([
      ["Code", "Name", "Qty Change"],
      ["JN-1", "Jeans", 2],
    ]);
    const file = new File([await workbook.xlsx.writeBuffer()], "drop.xlsx");
    fireEvent.drop(within(dialog).getByTestId("label-import-dropzone"), { dataTransfer: { files: [file] } });
    expect(await within(dialog).findByText("1 to update")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Import from Excel" })).toBeNull());
    expect(orderRows()).toEqual([]);
  });

  it("downloads the import template", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const dialog = await openImport(page);
    await page.user.click(within(dialog).getByRole("button", { name: "Download Template" }));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    expect(downloads.files[0].name).toBe("transfer_import_template.xlsx");
    expect(await sheetRows(downloads.files[0].blob)).toEqual([
      ["Code", "Name", "Qty Change"],
      ["ABC123", "Example Item", 10],
      ["XYZ456", "Another Item", -5],
    ]);
  });

  it("downloads the preview as Excel and PDF without unmatched or removed rows", async () => {
    const page = openOrder({ sources: [YARD.id] });
    const dialog = await openImport(page);
    await upload(page, dialog, SHEET);
    await within(dialog).findByText("1 unmatched");

    await page.user.click(within(dialog).getByRole("button", { name: "Excel" }));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    expect(downloads.files[0].name).toMatch(/^transfer-order-preview.*\.xlsx$/);
    expect(await sheetRows(downloads.files[0].blob)).toEqual([
      ["Item Name", "Qty"],
      ["Shirts", 6],
      [JEANS.name, 3],
    ]);

    await page.user.click(within(dialog).getByRole("button", { name: "PDF" }));
    await waitFor(() => expect(pdf.saved).toHaveLength(1));
    expect(pdf.saved[0]).toMatch(/^transfer-order-preview.*\.pdf$/);
    expect(pdf.tables).toEqual([
      [
        [1, "Shirts", 6],
        [2, "Jeans", 3],
      ],
    ]);
  });
});
