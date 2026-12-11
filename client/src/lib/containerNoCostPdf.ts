import { createPdfExportDocument, exportFileName } from "@/lib/exportFile";
import { createContainerExportHelpers } from "./createContainerExportHelpers";

// Preserve the existing supplier-facing, no-cost PDF format. This module has
// no global print side effects and can be called directly by a container page.
const { parseNumber, supplierLabel, containerNumber, truckNumber, fetchContainerExportData } =
  createContainerExportHelpers(["CODE", "NAME", "QTY", "RATE", "VALUE"]);
type ContainerExportPayload = NonNullable<Awaited<ReturnType<typeof fetchContainerExportData>>>;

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

export async function exportNoCostPdf(containerId: string): Promise<void> {
  const data = await fetchContainerExportData(containerId);
  if (!data?.container || !Array.isArray(data.purchaseOrders)) {
    throw new Error("Could not load container export data. Please try again.");
  }

  const rows = flattenNoCostRows(data);
  const totalQuantity = rows.reduce((sum, row) => sum + row.quantity, 0);
  const autoTable = (await import("jspdf-autotable")).default;
  const document = await createPdfExportDocument({ orientation: "portrait", unit: "mm", format: "a4" });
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
