import { XL } from "@shared/reportColors";
import { addCompanyHeading } from "../../../../lib/excelSheet";
import { loadCompanyDocumentIdentity } from "../../../../services/companyDocumentIdentity";
import type { CompanyDocumentIdentity } from "../../../../services/companyDocumentIdentity";
import { sendFinancialReport } from "../../../../services/companyReportWorkbook";
import { solidFill } from "../../../../lib/excelSheet";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Workbook, Worksheet } from "exceljs";
/**
 * orderPdfExportRoutes: OrderPendingExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { parseId } from "../../../../lib/parseId";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { factoryBales, customerOrders, customerOrderBales, customers } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";

import { buildExportFilename } from "../shared/orderHelpers";
import { toMoney } from "../../../../lib/money";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

export function registerOrderPendingExportRoutes(app: Express) {
  app.get("/api/factory/customer-orders/:id/pending-export", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const orderId = parseId(req.params.id);

      if (orderId === null) return res.status(400).json({ message: "Invalid id" });
      if (isNaN(orderId)) return res.status(400).json({ message: "Invalid order ID" });

      const [order] = await db
        .select()
        .from(customerOrders)
        .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
      if (!order) return res.status(404).json({ message: "Order not found" });

      const [customer] = await db.select().from(customers).where(eq(customers.id, order.customerId));
      const customerName = customer?.legalName || `order_${orderId}`;

      const baleLinks = await db
        .select()
        .from(customerOrderBales)
        .where(eq(customerOrderBales.orderId, orderId))
        .orderBy(customerOrderBales.id);

      const baleIds = baleLinks.map((b) => b.baleId).filter(Boolean);
      const baleRows =
        baleIds.length > 0 ? await db.select().from(factoryBales).where(inArray(factoryBales.id, baleIds)) : [];
      const baleMap = new Map(baleRows.map((b) => [b.id, b]));

      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Loading");

      const identity = await loadCompanyDocumentIdentity(companyId);
      addLoadingHeading(sheet, workbook, identity, customerName);
      sheet.addRow([]);

      const ldHdr = sheet.addRow(["#", "Ref Code", "Article Code", "Name", "Weight (kg)", "Total Weight (kg)"]);
      ldHdr.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: XL.white } };
        cell.fill = solidFill(XL.brand);
      });
      let runningTotal = 0;
      for (let i = 0; i < baleLinks.length; i++) {
        const link = baleLinks[i];
        const bale = baleMap.get(link.baleId);
        const weight = toMoney(link.weight || bale?.weightKg).toNumber();
        runningTotal += weight;
        const buildAddRowInput = () => ({
          seq: i + 1,
          refCode: link.baleReference || bale?.referenceNumber || bale?.baleCode || "",
          articleCode: link.articleCode || bale?.articleCode || "",
          name: link.baleName || bale?.productName || "",
          weight: Math.round(weight * 100) / 100,
          totalWeight: Math.round(runningTotal * 100) / 100,
        });
        const row = sheet.addRow(buildAddRowInput());
        row.getCell("weight").numFmt = "#,##0.00";
        row.getCell("totalWeight").numFmt = "#,##0.00";
      }

      const totalRow = sheet.addRow({
        seq: "",
        refCode: "",
        articleCode: "",
        name: "TOTAL",
        weight: Math.round(runningTotal * 100) / 100,
        totalWeight: Math.round(runningTotal * 100) / 100,
      });
      totalRow.font = { bold: true };
      totalRow.getCell("weight").numFmt = "#,##0.00";
      totalRow.getCell("totalWeight").numFmt = "#,##0.00";

      const safeName = buildExportFilename([String(orderId), customerName], "xlsx");
      await sendFinancialReport(res, workbook, `loading_${safeName}`, identity.appearance, [
        { name: "Loading", headerRow: ldHdr.number },
      ]);
    } catch (error: unknown) {
      logger.error("Error exporting pending loading:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
    }
  });

  // ───────────────────────────────────────────────
  // INVOICE EXPORT (PDF as HTML)
  // ───────────────────────────────────────────────
}

function addLoadingHeading(
  sheet: Worksheet,
  workbook: Workbook,
  identity: CompanyDocumentIdentity,
  customerName: string
) {
  sheet.columns = [
    { key: "seq", width: 6 },
    { key: "refCode", width: 20 },
    { key: "articleCode", width: 16 },
    { key: "name", width: 32 },
    { key: "weight", width: 14 },
    { key: "totalWeight", width: 18 },
  ];

  addCompanyHeading(workbook, sheet, identity, { columns: 6, logoColumn: 2.4 });
  const title = sheet.addRow([`Loading List — ${customerName}`]);
  title.getCell(1).font = { bold: true, size: 13 };
  title.getCell(1).alignment = { horizontal: "center" };
  sheet.mergeCells(title.number, 1, title.number, 6);
}
