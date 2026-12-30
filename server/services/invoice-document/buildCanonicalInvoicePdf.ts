// Extracted from ./factoryInvoiceDocumentService.ts to keep that module under the source-size cap.
import { PDF } from "@shared/reportColors";
import { FACTORY_INVOICE_EXTRA_LABELS } from "../shared/factoryInvoiceTranslations";
import type { CanonicalInvoiceDocument, InvoiceRenderOptions } from "./factoryInvoiceDocumentModel";
import { buildInvoiceRenderGroups, localizedLineCategory, localizedLineProduct } from "./factoryInvoiceRenderGroups";
import { buildCanonicalInvoiceFilename } from "./buildCanonicalInvoiceExcel";
import { createCanonicalInvoicePdfLayout } from "./createCanonicalInvoicePdfLayout";

function invoiceSummaryRows(
  document: CanonicalInvoiceDocument,
  labels: {
    subtotal: "المجموع الفرعي" | "Subtotal" | "Sous-total";
    freight: "Freight" | "الشحن" | "Fret";
    otherCharges: "Other Charges" | "رسوم أخرى" | "Autres frais";
    grandTotal: "Grand Total" | "المجموع الكلي" | "Total général";
  }
) {
  const otherChargeLines = document.charges.filter((charge) => charge.chargeType !== "FREIGHT");
  const summaryRows: Array<[string, number, boolean]> = [
    [labels.subtotal, document.subtotalBales, false],
    ...(document.freightAmount > 0
      ? ([[labels.freight, document.freightAmount, false]] as Array<[string, number, boolean]>)
      : []),
    ...(otherChargeLines.length > 0
      ? otherChargeLines.map(
          (charge) => [charge.name || labels.otherCharges, charge.amount, false] as [string, number, boolean]
        )
      : document.otherChargesTotal > 0
        ? ([[labels.otherCharges, document.otherChargesTotal, false]] as Array<[string, number, boolean]>)
        : []),
    [labels.grandTotal, document.grandTotal, true],
  ];
  return summaryRows;
}

export async function buildCanonicalInvoicePdf(
  document: CanonicalInvoiceDocument,
  options: InvoiceRenderOptions = {}
): Promise<{ buffer: Buffer; fileName: string }> {
  const canonicalInvoicePdfLayout = await createCanonicalInvoicePdfLayout(options, document);
  const {
    language,
    hideSelling,
    noCharges,
    labels,
    doc,
    completed,
    pageLeft,
    pageRight,
    usableWidth,
    textAlign,
    normalFont,
    boldFont,
    money,
    number,
    drawPageBranding,
    columns,
    drawTableHeader,
  } = canonicalInvoicePdfLayout;

  let y = drawTableHeader(drawPageBranding(true));
  let totalQty = 0;
  let totalWeight = 0;
  let totalAmount = 0;
  let lineNumber = 0;
  let stripeIndex = 0;
  const renderGroups = buildInvoiceRenderGroups(document, language);

  for (const group of renderGroups) {
    const processGroupLines = () => {
      for (const line of group.lines) {
        lineNumber += 1;
        totalQty += line.qty;
        totalWeight += line.totalWeight;
        totalAmount += line.totalPrice;
        const product = localizedLineProduct(line, language);
        const category = localizedLineCategory(line, language);
        const productHeight = doc.heightOfString(product, { width: columns[2].width - 4, align: textAlign });
        const categoryHeight = doc.heightOfString(category, { width: columns[3].width - 4, align: textAlign });
        const rowHeight = Math.max(16, Math.min(34, Math.max(productHeight, categoryHeight) + 6));

        if (y + rowHeight > doc.page.height - 42) {
          doc.addPage();
          y = drawTableHeader(drawPageBranding(false));
        }

        if (stripeIndex % 2 === 1) {
          doc.rect(pageLeft, y, usableWidth, rowHeight).fill(PDF.panel);
          doc.fillColor(PDF.ink);
        }
        stripeIndex += 1;

        const values: string[] = [
          String(lineNumber),
          line.articleCode,
          product,
          category,
          number(line.qty),
          number(line.weightPerBale),
          number(line.totalWeight),
          ...(hideSelling ? [] : [money(line.unitPrice), money(line.totalPrice)]),
        ];

        let x = pageLeft;
        values.forEach((value, columnIndex) => {
          const column = columns[columnIndex];
          doc.text(value, x + 2, y + 4, {
            width: column.width - 4,
            align: column.align,
            height: rowHeight - 6,
            ellipsis: true,
          });
          x += column.width;
        });
        y += rowHeight;
      }

      const subtotalHeight = 18;
      if (y + subtotalHeight > doc.page.height - 42) {
        doc.addPage();
        y = drawTableHeader(drawPageBranding(false));
      }

      doc.rect(pageLeft, y, usableWidth, subtotalHeight).fill(PDF.info);
      boldFont().fillColor(PDF.white).fontSize(8);
      const subtotalValues: string[] = [
        "",
        "",
        `${FACTORY_INVOICE_EXTRA_LABELS[language].subtotalPrefix} ${group.label}`,
        "",
        number(group.qty),
        "",
        number(group.totalWeight),
        ...(hideSelling
          ? []
          : [group.subtotalUnitPrice == null ? "" : money(group.subtotalUnitPrice), money(group.totalPrice)]),
      ];
      let subtotalX = pageLeft;
      subtotalValues.forEach((value, columnIndex) => {
        const column = columns[columnIndex];
        if (value) {
          doc.text(value, subtotalX + 2, y + 5, {
            width: column.width - 4,
            align: columnIndex === 2 ? "center" : column.align,
            lineBreak: false,
          });
        }
        subtotalX += column.width;
      });
      normalFont().fillColor(PDF.ink).fontSize(7.5);
      y += subtotalHeight;
    };
    processGroupLines();
  }

  if (y + 20 > doc.page.height - 42) {
    doc.addPage();
    y = drawTableHeader(drawPageBranding(false));
  }
  doc.rect(pageLeft, y, usableWidth, 18).fill(PDF.panel);
  boldFont().fillColor(PDF.ink).fontSize(8);
  const totalValues: string[] = [
    "",
    "",
    labels.totals,
    "",
    number(totalQty),
    "",
    number(totalWeight),
    ...(hideSelling ? [] : ["", money(totalAmount)]),
  ];
  let totalX = pageLeft;
  totalValues.forEach((value, columnIndex) => {
    const column = columns[columnIndex];
    if (value) {
      doc.text(value, totalX + 2, y + 5, { width: column.width - 4, align: column.align, lineBreak: false });
    }
    totalX += column.width;
  });
  y += 26;

  if (shouldDisplayCharges(hideSelling, noCharges)) {
    const collectOtherCharges = () => {
      const summaryRows = invoiceSummaryRows(document, labels);

      const boxWidth = 250;
      const boxX = pageRight - boxWidth;
      for (const [label, value, grand] of summaryRows) {
        if (y + 19 > doc.page.height - 36) {
          doc.addPage();
          y = drawPageBranding(false);
        }
        if (grand) {
          doc.rect(boxX, y, boxWidth, 19).fill(PDF.brand);
          boldFont().fillColor(PDF.white).fontSize(9);
        } else {
          doc
            .moveTo(boxX, y + 18)
            .lineTo(pageRight, y + 18)
            .lineWidth(0.3)
            .strokeColor(PDF.line)
            .stroke();
          normalFont().fillColor(PDF.ink).fontSize(8.5);
        }
        doc.text(label, boxX + 7, y + 5, { width: boxWidth * 0.58, align: textAlign, lineBreak: false });
        doc.text(money(value), boxX + boxWidth * 0.6, y + 5, {
          width: boxWidth * 0.37,
          align: "right",
          lineBreak: false,
        });
        y += 19;
      }
    };
    collectOtherCharges();
  }

  doc.end();
  const buffer = await completed;
  if (buffer.length < 5 || buffer.subarray(0, 4).toString("ascii") !== "%PDF") {
    throw new Error(FACTORY_INVOICE_EXTRA_LABELS.en.invalidPdf);
  }
  return { buffer, fileName: buildCanonicalInvoiceFilename(document, "pdf") };
}

function shouldDisplayCharges(hideSelling: boolean, noCharges: boolean) {
  return !hideSelling && !noCharges;
}
