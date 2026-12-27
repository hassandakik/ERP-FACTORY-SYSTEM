import type { Row } from "exceljs";
// Extracted from ./registerBaleReimportRoute.ts
import type { Response } from "express";
import { toMoney } from "../../../lib/money";
import { toArrayBuffer } from "../../../lib/bufferCompatibility";
import type { BaleImportRow } from "../../../services/factory/bales/baleReimportTypes";

/** Reads the uploaded workbook into bale rows, or answers 400 when it cannot be used. */
export async function readBaleReimportWorkbook(res: Response, fileBuffer: Buffer) {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(fileBuffer));
  const sheet = workbook.getWorksheet(1);
  if (!sheet) return { done: true as const, value: res.status(400).json({ message: "No worksheet found in file" }) };

  // 0-based, so the indexes below are getCell(index + 1). (Keyed by the
  // 1-based column number, the array had a hole at 0 and every
  // findIndex threw; the lookups were also one column off.)
  const headers: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber - 1] = String(cell.value || "")
      .trim()
      .toLowerCase();
  });

  const refIdx = headers.findIndex((h) => h.includes("reference"));
  const articleIdx = headers.findIndex((h) => h.includes("article"));
  const nameIdx = headers.findIndex((h) => h.includes("product name"));
  const catIdx = headers.findIndex((h) => h.includes("category"));
  const weightIdx = headers.findIndex((h) => h.includes("weight"));
  const costPerKgIdx = headers.findIndex((h) => h.includes("cost per kg"));
  const totalCostIdx = headers.findIndex((h) => h.includes("total cost"));
  const locIdIdx = headers.findIndex((h) => h.includes("location id"));
  const statusIdx = headers.findIndex((h) => h.includes("status"));
  const mixBatchIdx = headers.findIndex((h) => h.includes("mix batch"));
  const baleCodeIdx = headers.findIndex((h) => h.includes("bale code"));
  const gradeIdx = headers.findIndex((h) => h.includes("grade"));
  const finalizedIdx = headers.findIndex((h) => h.includes("finalized"));

  if (refIdx < 0 || nameIdx < 0 || weightIdx < 0) {
    return {
      done: true as const,
      value: res
        .status(400)
        .json({ message: "Excel must have at least: Reference Number, Product Name, Weight (kg) columns" }),
    };
  }

  const rows: BaleImportRow[] = [];
  const fileRefSet = new Set<string>();
  const fileDuplicates: string[] = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const refNum = String(row.getCell(refIdx + 1).value || "").trim();
    if (!refNum) return;

    if (fileRefSet.has(refNum)) {
      fileDuplicates.push(refNum);
    }
    fileRefSet.add(refNum);

    rows.push({
      referenceNumber: refNum,
      articleCode: textCell(row, articleIdx),
      productName: textCell(row, nameIdx),
      category: textCell(row, catIdx),
      weightKg: moneyCell(row, weightIdx),
      costPerKg: moneyCell(row, costPerKgIdx),
      totalCost: moneyCell(row, totalCostIdx),
      erpLocationId: idCell(row, locIdIdx),
      status: statusIdx >= 0 ? String(row.getCell(statusIdx + 1).value || "IN_STOCK").trim() : "IN_STOCK",
      mixBatchId: idCell(row, mixBatchIdx),
      baleCode: textCell(row, baleCodeIdx),
      grade: textCell(row, gradeIdx),
      finalizedAt: textCell(row, finalizedIdx),
    });
  });

  if (rows.length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "No bale rows found in Excel" }) };
  }

  if (fileDuplicates.length > 0) {
    return {
      done: true as const,
      value: res.status(400).json({
        message: `Duplicate reference numbers within the file: ${fileDuplicates.slice(0, 10).join(", ")}`,
      }),
    };
  }

  return { done: false as const, rows };
}

function textCell(row: Row, index: number) {
  return index >= 0 ? String(row.getCell(index + 1).value || "").trim() : "";
}
function moneyCell(row: Row, index: number) {
  return index >= 0 ? String(toMoney(String(row.getCell(index + 1).value ?? "")).toNumber() || "0") : "0";
}
function idCell(row: Row, index: number) {
  return index >= 0 ? parseInt(String(row.getCell(index + 1).value || "0")) || null : null;
}
