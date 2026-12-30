// Extracted from ./exports.ts
import { createCompanyPdf } from "../../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import { loadFileDates } from "../../../lib/fileDates";
import { drawCompanyHeading, streamPdf } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getExportPriceVisibility } from "../../../helpers/exportVisibility";
import { buildSafeFilename } from "../../../lib/contentDisposition";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryBaleProducts, customerProformas, customerProformaLines, customers, companies } from "@shared/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerProformaPdfExportRoute(app: Express) {
  app.get("/api/factory/customer-proformas/:id/export/pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const id = parseId(req.params.id);

      if (id === null) return res.status(400).json({ message: "Invalid id" });
      const [proforma] = await db
        .select()
        .from(customerProformas)
        .where(and(eq(customerProformas.id, id), eq(customerProformas.companyId, companyId)));
      if (!proforma) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));

      const rawLines = await db.select().from(customerProformaLines).where(eq(customerProformaLines.proformaId, id));

      const [customer] = await db.select().from(customers).where(eq(customers.id, proforma.customerId));
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId));

      // Fetch weight per bale + canonical name from factoryBaleProducts by articleCode
      const articleCodes = [...new Set(rawLines.map((l) => l.articleCode).filter(Boolean))];
      const wMap = new Map<string, number>();
      const nameMap = new Map<string, string>();
      if (articleCodes.length > 0) {
        const prods = await db
          .select({
            articleCode: factoryBaleProducts.articleCode,
            weightPerBaleKg: factoryBaleProducts.weightPerBaleKg,
            name: factoryBaleProducts.name,
          })
          .from(factoryBaleProducts)
          .where(
            and(
              eq(factoryBaleProducts.companyId, companyId),
              inArray(factoryBaleProducts.articleCode, articleCodes as string[]),
              isNull(factoryBaleProducts.deletedAt)
            )
          );
        prods.forEach((p) => {
          if (p.articleCode) {
            wMap.set(p.articleCode, toMoney(p.weightPerBaleKg).toNumber());
            nameMap.set(p.articleCode, p.name || "");
          }
        });
      }

      const { hideProformaPrice: hideSellingPdf } = await getExportPriceVisibility(req);

      const baseCurrencyPdf = company?.baseCurrency || "USD";
      const currencySymbolMapPdf: Record<string, string> = {
        USD: "$ ",
        GBP: "£",
        EUR: "€",
        CFA: "CFA ",
        XOF: "CFA ",
        XAF: "CFA ",
        CAD: "CA$ ",
        AUD: "A$ ",
        CHF: "CHF ",
        JPY: "¥",
        INR: "₹",
        AED: "AED ",
        MXN: "MX$ ",
        BRL: "R$ ",
        ZAR: "R",
        SGD: "S$ ",
        HKD: "HK$ ",
        NOK: "kr ",
        SEK: "kr ",
        DKK: "kr ",
      };
      const currSymPdf = currencySymbolMapPdf[baseCurrencyPdf.toUpperCase()] ?? baseCurrencyPdf + " ";
      const fmtPricePdf = (n: number) => currSymPdf + (n % 1 === 0 ? n.toLocaleString() : n.toFixed(2));
      const fmtKgPdf = (n: number) => (n % 1 === 0 ? String(n) : n.toFixed(2));

      const doc = await createCompanyPdf(companyId, { margin: 40, size: "A4" });
      streamPdf(res, doc, buildSafeFilename(["proforma", proforma.name], "pdf"));

      // ── Header ──
      const headerY = 40;

      drawCompanyHeading(doc, { y: headerY, gap: 0 });
      const titleY = Math.max(doc.y, headerY + 10) + 6;
      doc
        .fontSize(10)
        .font("Helvetica")
        .fillColor(PDF.muted)
        .text("PROFORMA INVOICE", 40, titleY, { width: 515, align: "center" });

      const headerBottom = doc.y + 4;
      doc
        .moveTo(40, headerBottom + 4)
        .lineTo(555, headerBottom + 4)
        .lineWidth(0.5)
        .strokeColor(PDF.line)
        .stroke();
      doc.lineWidth(1).strokeColor(PDF.ink);

      // ── Meta info ──
      const metaY = headerBottom + 12;
      const dateStr = (await loadFileDates(req.session.userId)).day(new Date());
      doc.fillColor(PDF.ink).fontSize(10).font("Helvetica");
      doc
        .text(`Customer:`, 40, metaY, { continued: true })
        .font("Helvetica-Bold")
        .text(` ${customer?.legalName || "N/A"}`);
      doc
        .font("Helvetica")
        .text(`Proforma:`, 40, doc.y + 2, { continued: true })
        .font("Helvetica-Bold")
        .text(` ${proforma.name}`);
      doc
        .font("Helvetica")
        .text(`Date:`, 40, doc.y + 2, { continued: true })
        .font("Helvetica-Bold")
        .text(` ${dateStr}`);

      doc.moveDown(1);

      // ── Table ──
      const centered = (header: string, width: number) => ({ header, width, align: "center" as const });
      doc.y += 4;
      const table = createPdfTable(doc, {
        columns: [
          centered("#", 22),
          centered("Code", 70),
          centered("Product Name", 178),
          centered("Qty", 45),
          centered("Kg/Bale", 48),
          ...(hideSellingPdf
            ? [centered("Total KG", 152)]
            : [centered("Pr/Bale", 52), centered("Total KG", 53), centered("Total Price", 47)]),
        ],
        header: { fill: PDF.brand, color: PDF.white, height: 16 },
        stripe: PDF.panel,
      });
      let totalQty = 0,
        totalKgAll = 0,
        totalPriceAll = 0;

      rawLines.forEach((line, idx: number) => {
        const qty = parseInt(String(line.quantity));
        const kgPerBale = wMap.get(line.articleCode) || 0;
        const price = toMoney(line.pricePerBale).toNumber();
        const totalKg = qty * kgPerBale;
        const totalPrice = qty * price;
        totalQty += qty;
        totalKgAll += totalKg;
        totalPriceAll += totalPrice;

        const vals = hideSellingPdf
          ? [
              String(idx + 1),
              line.articleCode,
              nameMap.get(line.articleCode) || line.productName || "",
              String(qty),
              fmtKgPdf(kgPerBale),
              fmtKgPdf(totalKg),
            ]
          : [
              String(idx + 1),
              line.articleCode,
              nameMap.get(line.articleCode) || line.productName || "",
              String(qty),
              fmtKgPdf(kgPerBale),
              fmtPricePdf(price),
              fmtKgPdf(totalKg),
              fmtPricePdf(totalPrice),
            ];
        table.row(vals);
      });

      const totVals = hideSellingPdf
        ? ["", "", "GRAND TOTAL", String(totalQty), "", fmtKgPdf(totalKgAll)]
        : ["", "", "GRAND TOTAL", String(totalQty), "", "", fmtKgPdf(totalKgAll), fmtPricePdf(totalPriceAll)];
      table.row(totVals, { fill: PDF.brandSoft, bold: true, height: 16, gap: 8, line: PDF.muted });

      doc.end();
    } catch (error: unknown) {
      logger.error("Error exporting proforma to PDF:", { error: error });
      sendHttpError(res, error);
    }
  });
}
