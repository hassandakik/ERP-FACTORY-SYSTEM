import { createCompanyPdf } from "../../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import { drawCompanyHeading, streamPdf } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";
import { sendUniversalExcelWorkbook } from "../../../services/universalExcelExport";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { UniversalExcelColumn, UniversalExcelWorkbookSpec } from "@shared/universal-excel/engine";
/**
 * factoryBaleExportRoutes: FactoryDailyReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  addInventoryValues,
  inventoryQuantity,
  inventoryUnitCost,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getUserHideAllCosts } from "../helpers/_helpersHelpers";
import { factoryMixBatches, factoryDailyUsages } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { loadDailyReportUsage } from "../../../services/factory/bale-exports/loadDailyReportUsage";

export function registerFactoryDailyReportRoutes(app: Express) {
  app.get("/api/factory/daily-report", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const date = req.query.date as string | undefined;
      const allTime = !date || date === "all";
      const whereClause = allTime
        ? eq(factoryDailyUsages.companyId, companyId)
        : and(eq(factoryDailyUsages.companyId, companyId), sql`${factoryDailyUsages.usedDate} = ${date}`);

      const usages = await db
        .select({
          id: factoryDailyUsages.id,
          mixBatchId: factoryDailyUsages.mixBatchId,
          kgUsed: factoryDailyUsages.kgUsed,
          operatorUser: factoryDailyUsages.operatorUser,
          usedDate: factoryDailyUsages.usedDate,
          notes: factoryDailyUsages.notes,
          createdAt: factoryDailyUsages.createdAt,
          batchCode: factoryMixBatches.batchCode,
          batchName: factoryMixBatches.name,
          costPerKg: factoryMixBatches.costPerKg,
        })
        .from(factoryDailyUsages)
        .innerJoin(factoryMixBatches, eq(factoryDailyUsages.mixBatchId, factoryMixBatches.id))
        .where(whereClause)
        .orderBy(factoryDailyUsages.usedDate, factoryDailyUsages.createdAt);

      const totalKgUsed = addInventoryValues(...usages.map((usage) => usage.kgUsed));
      res.json({ date: allTime ? "all" : date, allTime, usages, totalKgUsed: inventoryQuantity(totalKgUsed) });
    } catch (error: unknown) {
      logger.error("Error fetching daily report:", { error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/factory/daily-report/export", requireAuth, async (req: Request, res: Response) => {
    try {
      const resolveCompanyId = () => resolveActiveCompanyId(req);
      const companyId = resolveCompanyId();
      if (!companyId) return sendNoCompanySelected(res);
      const dateParam = req.query.date as string | undefined;
      const resolveFormat = () => (req.query.format as string) || "excel";
      const format = resolveFormat();
      const allTime = !dateParam || dateParam === "all";
      const filenameDate = allTime ? "all-time" : dateParam;
      const whereClause = allTime
        ? eq(factoryDailyUsages.companyId, companyId)
        : and(eq(factoryDailyUsages.companyId, companyId), sql`${factoryDailyUsages.usedDate} = ${dateParam}`);
      const { factoryConfig, usages, totalKgUsed } = await loadDailyReportUsage({ whereClause, companyId });
      const userHideAllCosts = await getUserHideAllCosts(req);
      const showCost = !factoryConfig?.hideAvgCost && !userHideAllCosts;

      if (format === "excel") {
        const columns: UniversalExcelColumn[] = [
          { key: "date", header: "Date", width: 14 },
          { key: "batchCode", header: "Batch Code", width: 18 },
          { key: "batchName", header: "Batch Name", width: 28 },
          { key: "operatorUser", header: "Operator", width: 20 },
          { key: "kgUsed", header: "KG Used", type: "decimal", width: 14, numFmt: "#,##0.000" },
        ];
        if (showCost) {
          columns.push({ key: "costPerKg", header: "Cost / KG", type: "money", width: 14 });
        }
        columns.push({ key: "notes", header: "Notes", width: 32 });
        const rows = usages.map((usage) => ({
          date: usage.usedDate,
          batchCode: usage.batchCode,
          batchName: usage.batchName || "",
          operatorUser: usage.operatorUser || "",
          kgUsed: toInventoryDecimal(usage.kgUsed).toNumber(),
          ...(showCost ? { costPerKg: toInventoryDecimal(usage.costPerKg).toNumber() } : {}),
          notes: usage.notes || "",
        }));
        const resolveCostCostPerKg = () => (showCost ? { costPerKg: null } : {});
        const spec: UniversalExcelWorkbookSpec = {
          schemaVersion: 1,
          mode: "report",
          title: "Factory Raw Production",
          sheets: [
            {
              kind: "table",
              name: "Production Report",
              columns,
              rows,
              footer: {
                date: "TOTAL",
                batchCode: "",
                batchName: "",
                operatorUser: "",
                kgUsed: totalKgUsed.toNumber(),
                ...resolveCostCostPerKg(),
                notes: "",
              },
            },
          ],
        };
        return await sendUniversalExcelWorkbook(res, `raw-production-report-${filenameDate}.xlsx`, spec, companyId);
      }
      if (format === "pdf") {
        const doc = await createCompanyPdf(companyId, { margin: 40, size: "A4", layout: "landscape" });
        streamPdf(res, doc, `raw-production-report-${filenameDate}.pdf`);

        addReportTitle(doc, allTime, dateParam);
        doc.moveDown();

        drawUsageTable(doc, usages, totalKgUsed, showCost);
        doc.end();
        return;
      }

      return res.status(400).json({ message: "Invalid format. Use excel or pdf." });
    } catch (error: unknown) {
      logger.error("Error exporting production report:", { error });
      sendHttpError(res, error);
    }
  });
}

function addReportTitle(doc: PDFKit.PDFDocument, allTime: boolean, dateParam: string | undefined) {
  drawCompanyHeading(doc);
  doc
    .fontSize(16)
    .font("Helvetica-Bold")
    .text(allTime ? "Raw Production Report — All Time" : "Raw Production Report", { align: "center" });
  if (!allTime) doc.fontSize(11).font("Helvetica").text(`Date: ${dateParam}`, { align: "center" });
}

type DailyUsage = Awaited<ReturnType<typeof loadDailyReportUsage>>;

function usageCells(usage: DailyUsage["usages"][number], showCost: boolean): string[] {
  return [
    usage.usedDate || "—",
    usage.batchCode,
    usage.batchName || "—",
    usage.operatorUser || "—",
    `${inventoryQuantity(usage.kgUsed)} kg`,
    ...(showCost ? [`$${inventoryUnitCost(usage.costPerKg)}`] : []),
    usage.notes || "—",
  ];
}

/** Same columns as the Excel file: no cost for a user who may not see it. */
function drawUsageTable(
  doc: PDFKit.PDFDocument,
  usages: DailyUsage["usages"],
  totalKgUsed: DailyUsage["totalKgUsed"],
  showCost: boolean
) {
  const table = createPdfTable(doc, {
    columns: [
      { header: "Date", width: 80 },
      { header: "Batch Code", width: 110 },
      { header: "Batch Name", width: 150 },
      { header: "Operator", width: 90 },
      { header: "KG Used", width: 75, align: "right" },
      ...(showCost ? [{ header: "Cost/KG", width: 75, align: "right" as const }] : []),
      { header: "Notes", width: showCost ? 132 : 207 },
    ],
    rowHeight: 18,
    paddingX: 4,
    paddingY: 4,
    header: { fontSize: 9, line: PDF.ink },
  });
  for (const usage of usages) table.row(usageCells(usage, showCost));
  const total = `Total KG Consumed: ${inventoryQuantity(totalKgUsed)} kg`;
  table.row(["", "", "", "", { text: total, span: showCost ? 3 : 2 }], {
    bold: true,
    fontSize: 10,
    gap: 8,
    line: PDF.ink,
  });
}
