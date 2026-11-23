// Extracted from ./registerBalesReimportRoutesPart1.ts
import type { Response } from "express";
import { toMoney } from "../../../lib/money";
import { toArrayBuffer } from "../../../lib/bufferCompatibility";
import type { BaleImportRow } from "./registerBalesReimportRoutesPart1Types";

/** Reads the uploaded workbook into bale rows, or answers 400 when it cannot be used. */
export async function registerBalesReimportRoutesPart1Step1(res: Response, fileBuffer: Buffer) {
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
      articleCode: articleIdx >= 0 ? String(row.getCell(articleIdx + 1).value || "").trim() : "",
      productName: nameIdx >= 0 ? String(row.getCell(nameIdx + 1).value || "").trim() : "",
      category: catIdx >= 0 ? String(row.getCell(catIdx + 1).value || "").trim() : "",
      weightKg:
        weightIdx >= 0 ? String(toMoney(String(row.getCell(weightIdx + 1).value ?? "")).toNumber() || "0") : "0",
      costPerKg:
        costPerKgIdx >= 0 ? String(toMoney(String(row.getCell(costPerKgIdx + 1).value ?? "")).toNumber() || "0") : "0",
      totalCost:
        totalCostIdx >= 0 ? String(toMoney(String(row.getCell(totalCostIdx + 1).value ?? "")).toNumber() || "0") : "0",
      erpLocationId: locIdIdx >= 0 ? parseInt(String(row.getCell(locIdIdx + 1).value || "0")) || null : null,
      status: statusIdx >= 0 ? String(row.getCell(statusIdx + 1).value || "IN_STOCK").trim() : "IN_STOCK",
      mixBatchId: mixBatchIdx >= 0 ? parseInt(String(row.getCell(mixBatchIdx + 1).value || "0")) || null : null,
      baleCode: baleCodeIdx >= 0 ? String(row.getCell(baleCodeIdx + 1).value || "").trim() : "",
      grade: gradeIdx >= 0 ? String(row.getCell(gradeIdx + 1).value || "").trim() : "",
      finalizedAt: finalizedIdx >= 0 ? String(row.getCell(finalizedIdx + 1).value || "").trim() : "",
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
