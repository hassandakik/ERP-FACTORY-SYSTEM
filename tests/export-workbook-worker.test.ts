/**
 * XLSX bytes are written on the workbook worker thread
 * (server/lib/exportWorker/workbookWorker.ts) and read back the same as an
 * in-thread write: values, number formats, styles, merges, frozen panes, images.
 */
import ExcelJS from "exceljs";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  stopWorkbookWorker,
  workbookWorkerStats,
  writeWorkbookBuffer,
} from "../server/lib/exportWorker/workbookWorker";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { defined } from "@shared/defined";

/**
 * ExcelJS types image bytes with its own `Buffer` declaration (an ArrayBuffer
 * stand-in); at runtime it reads a Node buffer.
 */
function isExcelImageBuffer(bytes: unknown): bytes is NonNullable<ExcelJS.Image["buffer"]> {
  return Buffer.isBuffer(bytes);
}

const PIXEL_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function sampleWorkbook() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Data", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Name", key: "name", width: 24 },
    { header: "Amount", key: "amount", width: 14, style: { numFmt: "#,##0.00" } },
  ];
  for (let i = 0; i < 500; i += 1) sheet.addRow({ name: `Row ${i}`, amount: i * 1.25 });
  sheet.getRow(1).font = { bold: true };
  sheet.mergeCells("D1:F1");
  sheet.getCell("D1").value = "Merged title";
  sheet.getCell("D1").border = { right: { style: "thin" }, bottom: { style: "thin" } };
  const pixel = Buffer.from(PIXEL_PNG, "base64");
  if (!isExcelImageBuffer(pixel)) throw new Error("expected a Node buffer");
  const image = workbook.addImage({
    buffer: pixel,
    extension: "png",
  });
  sheet.addImage(image, "H2:I3");
  return workbook;
}

async function readBack(bytes: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(bytes));
  const sheet = defined(workbook.getWorksheet("Data"), "Data worksheet");
  return {
    rows: sheet.rowCount,
    amount: sheet.getCell("B201").value,
    format: sheet.getCell("B201").numFmt,
    bold: sheet.getCell("A1").font?.bold,
    merges: sheet.model.merges,
    mergedEdge: sheet.getCell("F1").border,
    frozen: sheet.views[0]?.state,
    images: sheet.getImages().length,
  };
}

afterEach(() => {
  delete process.env.EXPORT_WORKER_DISABLED;
});

afterAll(async () => {
  await stopWorkbookWorker();
});

describe("workbook worker", () => {
  it("writes on the worker thread and matches an in-thread write", async () => {
    const before = workbookWorkerStats();
    const fromWorker = await writeWorkbookBuffer(sampleWorkbook());
    expect(workbookWorkerStats().workerWrites).toBe(before.workerWrites + 1);

    const inThread = Buffer.from(await sampleWorkbook().xlsx.writeBuffer());
    expect(await readBack(fromWorker)).toEqual(await readBack(inThread));
    expect(await readBack(fromWorker)).toMatchObject({
      rows: 501,
      amount: 248.75,
      format: "#,##0.00",
      bold: true,
      merges: ["D1:F1"],
      mergedEdge: { right: { style: "thin" }, bottom: { style: "thin" } },
      frozen: "frozen",
      images: 1,
    });
  });

  it("writes on the request thread when the worker is turned off", async () => {
    process.env.EXPORT_WORKER_DISABLED = "1";
    const before = workbookWorkerStats();
    const bytes = await writeWorkbookBuffer(sampleWorkbook());
    expect(workbookWorkerStats()).toEqual({ ...before, threadWrites: before.threadWrites + 1 });
    expect((await readBack(bytes)).rows).toBe(501);
  });
});
