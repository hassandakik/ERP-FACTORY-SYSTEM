// Extracted from ./containerExportEnhancements.ts
import { XL } from "@shared/reportColors";
import type ExcelJS from "exceljs";

interface ContainerExportLineItem {
  stockItemCode?: string | null;
  stockItemName?: string | null;
  quantity?: string | number | null;
  rate?: string | number | null;
  lineTotal?: string | number | null;
}

interface ContainerExportPurchaseOrder {
  freight?: string | number | null;
  surcharge?: string | number | null;
  fumigation?: string | number | null;
  documentCharges?: string | number | null;
  discount?: string | number | null;
  otherCharges?: string | number | null;
  lineItems?: ContainerExportLineItem[] | null;
}

interface ContainerExportPayload {
  container?: {
    containerNumber?: string | null;
    numberPlate?: string | null;
    truckNumber?: string | null;
    supplierCode?: string | null;
    supplierName?: string | null;
  } | null;
  supplier?: {
    code?: string | null;
    legalName?: string | null;
  } | null;
  purchaseOrders?: ContainerExportPurchaseOrder[] | null;
}

interface FullExportRow {
  code: ExcelJS.CellValue;
  name: ExcelJS.CellValue;
  nameText: string;
  quantity: number;
  rate: number;
  value: number;
}

export function createContainerExportHelpers(FULL_EXPORT_HEADERS: readonly ["CODE", "NAME", "QTY", "RATE", "VALUE"]) {
  function parseNumber(value: unknown): number {
    const parsed = Number.parseFloat(String(value ?? "0").replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function collectFullExportCharges(data: ContainerExportPayload | null): Array<{ label: string; amount: number }> {
    let freight = 0;
    let surcharge = 0;
    let fumigation = 0;
    let documentCharges = 0;
    let discount = 0;
    let otherCharges = 0;

    for (const purchaseOrder of data?.purchaseOrders || []) {
      freight += parseNumber(purchaseOrder.freight);
      surcharge += parseNumber(purchaseOrder.surcharge);
      fumigation += parseNumber(purchaseOrder.fumigation);
      documentCharges += parseNumber(purchaseOrder.documentCharges);
      discount += parseNumber(purchaseOrder.discount);
      otherCharges += parseNumber(purchaseOrder.otherCharges);
    }

    return [
      { label: "FREIGHT", amount: freight },
      { label: "SURCHARGE", amount: surcharge },
      { label: "FUMIGATION", amount: fumigation },
      { label: "DOCUMENT CHARGES", amount: documentCharges },
      { label: "OTHER CHARGES", amount: otherCharges },
      { label: "DISCOUNT", amount: -discount },
    ].filter((charge) => Math.abs(charge.amount) > 0.0000001);
  }

  function currentContainerId(): string | null {
    const match = window.location.pathname.match(/^\/(?:properties\/)?containers\/(\d+)\/?$/);
    return match?.[1] ?? null;
  }

  function supplierLabel(data: ContainerExportPayload | null): string {
    return (
      data?.supplier?.code ||
      data?.container?.supplierCode ||
      data?.supplier?.legalName ||
      data?.container?.supplierName ||
      "CONTAINER EXPORT"
    );
  }

  function containerNumber(data: ContainerExportPayload | null): string {
    return data?.container?.containerNumber || "";
  }

  function truckNumber(data: ContainerExportPayload | null): string {
    return data?.container?.numberPlate || data?.container?.truckNumber || "";
  }

  async function fetchContainerExportData(containerId: string): Promise<ContainerExportPayload | null> {
    const response = await fetch(`/api/containers/${containerId}/export`, {
      credentials: "include",
      headers: { "x-bypass-request-storm-guard": "1" },
    });
    if (!response.ok) return null;
    return (await response.json()) as ContainerExportPayload;
  }

  function applyBorder(cell: ExcelJS.Cell): void {
    cell.border = {
      top: { style: "thin", color: { argb: XL.line } },
      bottom: { style: "thin", color: { argb: XL.line } },
      left: { style: "thin", color: { argb: XL.line } },
      right: { style: "thin", color: { argb: XL.line } },
    };
  }

  function styleTitleRow(row: ExcelJS.Row): void {
    row.height = 28;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brand } };
      cell.font = { bold: true, color: { argb: XL.white }, size: 13 };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      applyBorder(cell);
    });
  }

  function styleInfoRow(row: ExcelJS.Row): void {
    row.height = 22;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brandTint } };
      cell.font = { bold: true, size: 11, color: { argb: XL.ink } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      applyBorder(cell);
    });
  }

  function styleHeaderRow(row: ExcelJS.Row): void {
    row.height = 22;
    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.ink } };
      cell.font = { bold: true, color: { argb: XL.white }, size: 10 };
      cell.alignment = {
        horizontal: columnNumber === 3 ? "left" : "center",
        vertical: "middle",
      };
      applyBorder(cell);
    });
  }

  function isSimpleFullExportSheet(worksheet: ExcelJS.Worksheet): boolean {
    if (worksheet.name !== "Container Items") return false;
    return FULL_EXPORT_HEADERS.every(
      (header, index) =>
        worksheet
          .getCell(1, index + 1)
          .text.trim()
          .toUpperCase() === header
    );
  }

  function readFullExportRows(worksheet: ExcelJS.Worksheet): FullExportRow[] {
    const rows: FullExportRow[] = [];
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      if (!row.hasValues) continue;
      rows.push({
        code: row.getCell(1).value,
        name: row.getCell(2).value,
        nameText: row.getCell(2).text.trim(),
        quantity: parseNumber(row.getCell(3).text),
        rate: parseNumber(row.getCell(4).text),
        value: parseNumber(row.getCell(5).text),
      });
    }
    return rows.sort((left, right) =>
      left.nameText.localeCompare(right.nameText, undefined, { sensitivity: "base", numeric: true })
    );
  }
  return {
    parseNumber,
    collectFullExportCharges,
    currentContainerId,
    supplierLabel,
    containerNumber,
    truckNumber,
    fetchContainerExportData,
    applyBorder,
    styleTitleRow,
    styleInfoRow,
    styleHeaderRow,
    isSimpleFullExportSheet,
    readFullExportRows,
  };
}
