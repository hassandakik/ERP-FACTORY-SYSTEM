import { contentDisposition } from "../../lib/contentDisposition";
import { sendGcLshiMovement } from "./gcLshiMovement";
import type { Request, Response } from "express";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { logAudit } from "../helpers/_helpers";
import { getClientDate } from "../../lib/dateUtils";
import { buildNetPositionExcel } from "./buildNetPositionExcel";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import { getSessionUserId } from "../../lib/requestContext";

export function registerStatsNetPositionRoutes(app: Express) {
  app.get(
    "/api/stats/net-position/gc-lshi-movement",
    requireAuth,
    requireNonPOS,
    requireRole("Admin"),
    async (req, res) => {
      try {
        return await sendGcLshiMovement(req, res);
      } catch (error: unknown) {
        logger.warn("GC–LSHI movement unavailable", { error });
        return res.status(503).json({ message: "GC–LSHI movement unavailable" });
      }
    }
  );
  app.get("/api/stats/net-position-excel", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const netPositionExcelResult = await buildNetPositionExcel(req, res);
      if (netPositionExcelResult.done) return netPositionExcelResult.value;
      const { companyId, wb } = netPositionExcelResult;
      await sendNetPositionExcel({ companyId, wb }, req, res);
    } catch (error: unknown) {
      logger.error("Net position Excel error:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
    }
  });

  // Get monthly sales and profit data for Dashboard charts
}

async function sendNetPositionExcel(
  {
    companyId,
    wb,
  }: Pick<Extract<Awaited<ReturnType<typeof buildNetPositionExcel>>, { done: false }>, "companyId" | "wb">,
  req: Request,
  res: Response
) {
  // ── Send file ─────────────────────────────────────────────────────────
  const dateTag = getClientDate(req);
  styleUniversalFinancialWorkbook(wb, wb.worksheets?.map((ws) => ({ name: ws.name })) ?? []);
  const xlsBuffer = Buffer.from(await wb.xlsx.writeBuffer());
  // Non-fatal: audit write must not block the Excel download
  try {
    await logAudit({
      userId: getSessionUserId(req),
      username: req.session.username || getSessionUserId(req),
      companyId,
      action: "export",
      tableName: "reports",
      recordId: null,
      recordIdentifier: `Net Position Excel — ${dateTag}`,
      changes: { format: { old: null, new: "xlsx" } },
    });
  } catch (auditErr) {
    logger.error("[NetPositionExcel] audit write failed:", { error: auditErr });
  }
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", contentDisposition(`Net_Position_${dateTag}.xlsx`));
  res.setHeader("Content-Length", xlsBuffer.byteLength);
  res.end(xlsBuffer);
  return {};
}
