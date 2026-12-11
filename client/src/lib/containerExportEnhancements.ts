import type ExcelJS from "exceljs";
import { exportFileName } from "@/lib/exportFile";
import { createContainerExportHelpers } from "./createContainerExportHelpers";
import { createFullExportSheetPreparer } from "./createFullExportSheetPreparer";

// prettier-ignore
(() => {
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


const FULL_EXPORT_HEADERS = ["CODE", "NAME", "QTY", "RATE", "VALUE"] as const;
let workbookEnhancementInstalled = false;

const containerExportHelpers = createContainerExportHelpers(FULL_EXPORT_HEADERS);
const { parseNumber, collectFullExportCharges, currentContainerId, supplierLabel, containerNumber, truckNumber, fetchContainerExportData, applyBorder, styleTitleRow, styleInfoRow, styleHeaderRow, isSimpleFullExportSheet, readFullExportRows } = containerExportHelpers;

const fullExportSheetPreparer = createFullExportSheetPreparer({ isSimpleFullExportSheet, readFullExportRows, supplierLabel, styleTitleRow, containerNumber, truckNumber, styleInfoRow, styleHeaderRow, applyBorder, collectFullExportCharges });
const { prepareFullExportSheet } = fullExportSheetPreparer;

async function installWorkbookEnhancement(): Promise<void> {
  if (workbookEnhancementInstalled) return;
  workbookEnhancementInstalled = true;

  const { ExcelJS: ClientExcelJS } = await import("./excelHelper");
  const BaseWorkbook = ClientExcelJS.Workbook;

  class ContainerExportWorkbook extends BaseWorkbook {
    private containerItemsWorksheet: ExcelJS.Worksheet | null = null;
    private fullExportWriteHookInstalled = false;

    override addWorksheet(
      name?: string,
      options?: Partial<ExcelJS.AddWorksheetOptions>
    ): ExcelJS.Worksheet {
      const worksheet = super.addWorksheet(name, options);
      if (name === "Container Items") {
        this.containerItemsWorksheet = worksheet;
        this.installFullExportWriteHook();
      }
      return worksheet;
    }

    private installFullExportWriteHook(): void {
      if (this.fullExportWriteHookInstalled) return;
      this.fullExportWriteHookInstalled = true;
      const previousWriteBuffer = this.xlsx.writeBuffer.bind(this.xlsx);

      this.xlsx.writeBuffer = async () => {
        const worksheet = this.containerItemsWorksheet;
        if (worksheet && isSimpleFullExportSheet(worksheet)) {
          const containerId = currentContainerId();
          const metadata = containerId ? await fetchContainerExportData(containerId).catch(() => null) : null;
          prepareFullExportSheet(worksheet, metadata);
        }
        return previousWriteBuffer();
      };
    }
  }

  (ClientExcelJS as unknown as { Workbook: typeof BaseWorkbook }).Workbook = ContainerExportWorkbook;
}

function flattenNoCostRows(data: ContainerExportPayload): Array<{ description: string; quantity: number }> {
  const rows: Array<{ description: string; quantity: number }> = [];
  for (const purchaseOrder of data.purchaseOrders || []) {
    for (const item of purchaseOrder.lineItems || []) {
      rows.push({
        description: item.stockItemName || "",
        quantity: parseNumber(item.quantity),
      });
    }
  }
  return rows.sort((left, right) =>
    left.description.localeCompare(right.description, undefined, { sensitivity: "base", numeric: true })
  );
}

async function exportNoCostPdf(containerId: string): Promise<void> {
  const data = await fetchContainerExportData(containerId);
  if (!data) throw new Error();

  const rows = flattenNoCostRows(data);
  const totalQuantity = rows.reduce((sum, row) => sum + row.quantity, 0);
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const document = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = document.internal.pageSize.getWidth();
  const left = 10;
  const tableWidth = pageWidth - left * 2;
  const label = supplierLabel(data);
  const number = containerNumber(data);
  const truck = truckNumber(data);

  const drawDocumentHeader = () => {
    document.setFillColor(27, 42, 74);
    document.rect(left, 8, tableWidth, 8, "F");
    document.setTextColor(255, 255, 255);
    document.setFont("helvetica", "bold");
    document.setFontSize(10);
    document.text(label, pageWidth / 2, 13, { align: "center" });

    document.setFillColor(189, 215, 238);
    document.rect(left, 16, tableWidth, 8, "F");
    document.setTextColor(23, 32, 51);
    document.setFontSize(8.5);
    document.text(`CONTAINER: ${number}`, left + 3, 21.3);
    document.text(`TRUCK: ${truck}`, pageWidth - left - 3, 21.3, { align: "right" });
  };

  const bodyRows: Array<[string | number, string, string | number]> = rows.map((row, index) => [
    index + 1,
    row.description,
    row.quantity,
  ]);
  bodyRows.push(["TOTAL Q'TY", "", totalQuantity]);
  const totalRowIndex = bodyRows.length - 1;

  autoTable(document, {
    startY: 28,
    margin: { top: 28, right: left, bottom: 12, left },
    head: [["NO", "DESCRIPTION", "Q'TY"]],
    body: bodyRows,
    theme: "grid",
    tableWidth,
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 1.5,
      lineColor: [184, 194, 207],
      lineWidth: 0.15,
      textColor: [23, 32, 51],
      valign: "middle",
    },
    headStyles: {
      fillColor: [46, 59, 78],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    alternateRowStyles: { fillColor: [242, 246, 252] },
    columnStyles: {
      0: { cellWidth: 16, halign: "center" },
      1: { cellWidth: tableWidth - 42, halign: "left" },
      2: { cellWidth: 26, halign: "center" },
    },
    didParseCell: (hookData) => {
      if (hookData.section === "body" && hookData.row.index === totalRowIndex) {
        hookData.cell.styles.fillColor = [27, 42, 74];
        hookData.cell.styles.textColor = [255, 255, 255];
        hookData.cell.styles.fontStyle = "bold";
        hookData.cell.styles.halign = hookData.column.index === 2 ? "center" : "right";
      }
    },
    didDrawPage: drawDocumentHeader,
  });

  document.save(exportFileName(`container ${number || containerId} no cost`, "pdf"));
}

const nativePrint = window.print.bind(window);
window.print = () => {
  const containerId = currentContainerId();
  if (!containerId) {
    nativePrint();
    return;
  }
  void exportNoCostPdf(containerId).catch(() => nativePrint());
};

if (currentContainerId()) {
  void installWorkbookEnhancement();
}

document.addEventListener(
  "click",
  (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-testid="button-export-dropdown"]')) {
      void installWorkbookEnhancement();
    }
  },
  true
);
})();
