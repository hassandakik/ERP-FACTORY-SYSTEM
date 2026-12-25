// Extracted from ./buildCanonicalInvoicePdf.ts
import fs from "fs";
import path from "path";
import { applyFactoryPdfLanguage, FACTORY_DOCUMENT_LABELS } from "../factoryDocumentLanguage";
import type { CanonicalInvoiceDocument, InvoiceRenderOptions } from "./factoryInvoiceDocumentModel";
import { concatBuffers, currencySymbol, unitPriceLabel } from "./buildCanonicalInvoiceExcel";

/** Draws the logo when the file is there and returns where the title starts. */
function drawInvoiceLogo(firstPage: boolean, doc: PDFKit.PDFDocument) {
  let y = 26;
  if (firstPage) {
    const logo = path.join(process.cwd(), "server", "hmd-logo.png");
    if (fs.existsSync(logo)) {
      try {
        doc.image(logo, (doc.page.width - 150) / 2, 18, { width: 150 });
        y = 82;
      } catch {
        y = 28;
      }
    }
  }
  return y;
}

export async function createCanonicalInvoicePdfLayout(
  options: InvoiceRenderOptions,
  document: CanonicalInvoiceDocument
) {
  const language = options.language ?? "en";
  const hideSelling = options.hideSelling === true;
  const noCharges = options.noCharges === true;
  const labels = FACTORY_DOCUMENT_LABELS[language];
  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument({ margin: 32, size: "A4", layout: "landscape", bufferPages: false });
  applyFactoryPdfLanguage(doc, language);

  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    doc.on("end", () => resolve(concatBuffers(chunks)));
    doc.on("error", reject);
  });

  const pageLeft = 32;
  const pageRight = doc.page.width - 32;
  const usableWidth = pageRight - pageLeft;
  const rtl = language === "ar";
  const textAlign: "left" | "right" = rtl ? "right" : "left";
  const normalFont = () => {
    if (rtl) applyFactoryPdfLanguage(doc, language);
    else doc.font("Helvetica");
    return doc;
  };
  const boldFont = () => {
    if (rtl) applyFactoryPdfLanguage(doc, language);
    else doc.font("Helvetica-Bold");
    return doc;
  };
  const symbol = currencySymbol(document.baseCurrency);
  const money = (value: number) =>
    symbol === "CFA"
      ? `CFA ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `${symbol}${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const number = (value: number) =>
    value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  const drawPageBranding = (firstPage: boolean) => {
    let y = drawInvoiceLogo(firstPage, doc);
    boldFont()
      .fontSize(firstPage ? 14 : 10)
      .fillColor("#000000");
    doc.text(firstPage ? labels.invoice : `${labels.invoice} — ${document.invoiceNumber}`, pageLeft, y, {
      width: usableWidth,
      align: "center",
    });
    y = doc.y + 6;

    drawFirstPageHeader();
    return y;

    function drawFirstPageHeader() {
      if (firstPage) {
        doc.moveTo(pageLeft, y).lineTo(pageRight, y).lineWidth(0.5).strokeColor("#cccccc").stroke();
        y += 9;
        const leftMeta: Array<[string, string]> = [
          [labels.invoiceNo, document.invoiceNumber],
          [labels.customer, document.customerName || "-"],
          [labels.date, document.orderDate || "-"],
        ];
        const rightMeta: Array<[string, string]> = [
          [labels.container, document.containerNumber || "-"],
          [labels.destination, document.destination || "-"],
          [labels.status, document.status.replaceAll("_", " ")],
          ...(document.dispatchTrips?.length
            ? [
                [
                  "Dispatch trips",
                  document.dispatchTrips.map((t) => "#" + String(t.dispatchNumber).padStart(3, "0")).join(", "),
                ] as [string, string],
              ]
            : []),
        ];
        normalFont().fontSize(8).fillColor("#000000");
        let metaY = y;
        for (let i = 0; i < Math.max(leftMeta.length, rightMeta.length); i++) {
          const left = leftMeta[i];
          const right = rightMeta[i];
          if (left) {
            boldFont().text(`${left[0]}: `, pageLeft, metaY, { continued: true, width: usableWidth / 2 - 10 });
            normalFont().text(left[1]);
          }
          if (right) {
            const rightX = pageLeft + usableWidth / 2;
            boldFont().text(`${right[0]}: `, rightX, metaY, {
              continued: true,
              width: usableWidth / 2,
              align: textAlign,
            });
            normalFont().text(right[1], { align: textAlign });
          }
          metaY += 13;
        }
        y = metaY + 4;
      } else {
        y += 3;
      }
    }
  };

  const columnDefs = hideSelling
    ? [
        { key: "index", title: "#", width: 28, align: "center" as const },
        { key: "code", title: labels.articleCode, width: 86, align: textAlign },
        { key: "product", title: labels.product, width: 240, align: textAlign },
        { key: "category", title: labels.category, width: 145, align: textAlign },
        { key: "qty", title: labels.quantity, width: 48, align: "right" as const },
        { key: "wtBale", title: labels.weightPerBale, width: 72, align: "right" as const },
        { key: "totalWt", title: labels.totalWeight, width: 78, align: "right" as const },
      ]
    : [
        { key: "index", title: "#", width: 26, align: "center" as const },
        { key: "code", title: labels.articleCode, width: 76, align: textAlign },
        { key: "product", title: labels.product, width: 185, align: textAlign },
        { key: "category", title: labels.category, width: 105, align: textAlign },
        { key: "qty", title: labels.quantity, width: 40, align: "right" as const },
        { key: "wtBale", title: labels.weightPerBale, width: 58, align: "right" as const },
        { key: "totalWt", title: labels.totalWeight, width: 64, align: "right" as const },
        { key: "price", title: unitPriceLabel(document, language), width: 78, align: "right" as const },
        { key: "total", title: labels.total, width: 82, align: "right" as const },
      ];

  const totalColumnWidth = columnDefs.reduce((sum, column) => sum + column.width, 0);
  const scale = usableWidth / totalColumnWidth;
  const columns = columnDefs.map((column) => ({ ...column, width: column.width * scale }));
  const drawTableHeader = (y: number) => {
    const height = 18;
    doc.rect(pageLeft, y, usableWidth, height).fill("#1F3864");
    boldFont().fillColor("#ffffff").fontSize(7.5);
    let x = pageLeft;
    for (const column of columns) {
      doc.text(column.title, x + 2, y + 5, {
        width: column.width - 4,
        align: column.align,
        lineBreak: false,
      });
      x += column.width;
    }
    normalFont().fillColor("#000000").fontSize(7.5);
    return y + height;
  };
  return {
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
  };
}
