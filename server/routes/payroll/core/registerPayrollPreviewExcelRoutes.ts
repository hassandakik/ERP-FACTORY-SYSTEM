// Extracted from ./preview.ts
import { XL } from "@shared/reportColors";
import { sendFinancialReport } from "../../../services/companyReportWorkbook";
import { addCompanyHeading } from "../../../lib/excelSheet";
import { loadCompanyDocumentIdentity } from "../../../services/companyDocumentIdentity";
import { solidFill } from "../../../lib/excelSheet";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { payrollPreviewExcelInput } from "./payrollCoreSchemas";
import ExcelJS from "exceljs";
import { getFactoryCompanyId } from "./_helpers";

const SHEET_COLUMNS = [
  { key: "code", width: 14 },
  { key: "name", width: 28 },
  { key: "position", width: 20 },
  { key: "present", width: 14 },
  { key: "total", width: 13 },
  { key: "absent", width: 13 },
  { key: "base", width: 13 },
  { key: "bonus", width: 12 },
  { key: "overtime", width: 14 },
  { key: "transMo", width: 16 },
  { key: "transPaid", width: 16 },
  { key: "salDed", width: 18 },
  { key: "advDed", width: 18 },
  { key: "net", width: 14 },
] as const;
const MONEY_KEYS = ["base", "bonus", "overtime", "transMo", "transPaid", "salDed", "advDed", "net"] as const;

export function registerPayrollPreviewExcelRoutes(app: Express) {
  // POST /api/factory/payrolls/preview-excel — styled ExcelJS export of the payroll preview
  app.post(
    "/api/factory/payrolls/preview-excel",
    requireAuth,
    validateRequest(payrollPreviewExcelInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        const { periodStart, periodEnd, rows } = req.body as {
          periodStart: string;
          periodEnd: string;
          rows: Array<{
            employeeCode: string | null;
            name: string;
            position: string | null;
            presentDays: number;
            totalWorkingDays: number;
            absentDays: number;
            base: number;
            bonus: number;
            overtimePay?: number;
            transportMonthly: number;
            transportPaid: number;
            salaryDeduction: number;
            advanceDeduction: number;
            net: number;
          }>;
        };
        if (!companyId || !periodStart || !periodEnd || !Array.isArray(rows)) {
          return res.status(400).json({ message: "companyId, periodStart, periodEnd and rows required" });
        }

        const identity = await loadCompanyDocumentIdentity(companyId);

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet("Payroll");

        const NUM_COLS = 14;

        // Rows 1 and 2 — logo and company name
        addCompanyHeading(wb, ws, identity, { columns: NUM_COLS, logoWidth: 260, logoHeight: 72, fontSize: 15 });

        // Row 3 — report title
        const rTitle = ws.addRow(["Payroll Preview"]);
        rTitle.getCell(1).font = { bold: true, size: 12, color: { argb: XL.brand } };
        rTitle.getCell(1).alignment = { horizontal: "center" };
        ws.mergeCells(rTitle.number, 1, rTitle.number, NUM_COLS);

        // Row 4 — period
        const rPeriod = ws.addRow([`Period: ${periodStart}  →  ${periodEnd}`]);
        rPeriod.getCell(1).font = { size: 10, color: { argb: XL.muted }, italic: true };
        rPeriod.getCell(1).alignment = { horizontal: "center" };
        ws.mergeCells(rPeriod.number, 1, rPeriod.number, NUM_COLS);

        ws.addRow([]); // spacer

        // ── Column definitions ────────────────────────────────────────────────
        ws.columns = [...SHEET_COLUMNS];

        // ── Header row ────────────────────────────────────────────────────────
        const HDR_BG = XL.brand;
        const HDR_FG = XL.white;
        const hdr = ws.addRow([
          "Code",
          "Name",
          "Position",
          "Present Days",
          "Total Days",
          "Absent Days",
          "Base ($)",
          "Bonus ($)",
          "Overtime ($)",
          "Transport/mo ($)",
          "Transport Paid ($)",
          "Salary Deduction ($)",
          "Advance Deduction ($)",
          "Net Pay ($)",
        ]);
        hdr.height = 22;
        hdr.eachCell((cell) => {
          cell.fill = solidFill(HDR_BG);
          cell.font = { bold: true, color: { argb: HDR_FG }, size: 10 };
          cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          cell.border = {
            top: { style: "thin", color: { argb: XL.brandTint } },
            bottom: { style: "thin", color: { argb: XL.brandTint } },
            left: { style: "thin", color: { argb: XL.brandTint } },
            right: { style: "thin", color: { argb: XL.brandTint } },
          };
        });

        // ── Data rows ─────────────────────────────────────────────────────────
        const MONEY_FMT = "#,##0.00";
        const DAYS_FMT = "#,##0.0";
        const EVEN_BG = XL.white;
        const ODD_BG = XL.panel;

        let totalBase = 0,
          totalBonus = 0,
          totalOvertime = 0,
          totalTransMo = 0,
          totalTransPaid = 0;
        let totalSalDed = 0,
          totalAdvDed = 0,
          totalNet = 0;

        rows.forEach((r, idx) => {
          const bg = idx % 2 === 0 ? EVEN_BG : ODD_BG;
          const dataRow = ws.addRow({
            code: r.employeeCode || "—",
            name: r.name,
            position: r.position || "—",
            present: r.presentDays,
            total: r.totalWorkingDays,
            absent: r.absentDays,
            base: r.base,
            bonus: r.bonus,
            overtime: r.overtimePay ?? 0,
            transMo: r.transportMonthly,
            transPaid: r.transportPaid,
            salDed: r.salaryDeduction,
            advDed: r.advanceDeduction,
            net: r.net,
          });
          dataRow.height = 18;
          dataRow.eachCell((cell) => {
            cell.fill = solidFill(bg);
            cell.alignment = { vertical: "middle" };
            cell.border = {
              top: { style: "hair", color: { argb: XL.line } },
              bottom: { style: "hair", color: { argb: XL.line } },
              left: { style: "hair", color: { argb: XL.line } },
              right: { style: "hair", color: { argb: XL.line } },
            };
          });

          // Align text cols left, numbers right
          dataRow.getCell("code").alignment = { horizontal: "left", vertical: "middle" };
          dataRow.getCell("name").alignment = { horizontal: "left", vertical: "middle" };
          dataRow.getCell("position").alignment = { horizontal: "left", vertical: "middle" };

          // Money / days formats
          (["present", "total", "absent"] as const).forEach((k) => {
            dataRow.getCell(k).numFmt = DAYS_FMT;
            dataRow.getCell(k).alignment = { horizontal: "center", vertical: "middle" };
          });
          MONEY_KEYS.forEach((k) => {
            dataRow.getCell(k).numFmt = MONEY_FMT;
            dataRow.getCell(k).alignment = { horizontal: "right", vertical: "middle" };
          });

          // Accumulate totals
          totalBase += r.base;
          totalBonus += r.bonus;
          totalOvertime += r.overtimePay ?? 0;
          totalTransMo += r.transportMonthly;
          totalTransPaid += r.transportPaid;
          totalSalDed += r.salaryDeduction;
          totalAdvDed += r.advanceDeduction;
          totalNet += r.net;
        });

        // ── Totals row ────────────────────────────────────────────────────────
        ws.addRow([]); // thin gap
        const totRow = ws.addRow({
          code: "",
          name: "TOTAL",
          position: "",
          present: "",
          total: "",
          absent: "",
          base: totalBase,
          bonus: totalBonus,
          overtime: totalOvertime,
          transMo: totalTransMo,
          transPaid: totalTransPaid,
          salDed: totalSalDed,
          advDed: totalAdvDed,
          net: totalNet,
        });
        totRow.height = 22;
        totRow.eachCell((cell) => {
          cell.fill = solidFill(XL.brand);
          cell.font = { bold: true, color: { argb: XL.white }, size: 10 };
          cell.alignment = { horizontal: "right", vertical: "middle" };
          cell.border = {
            top: { style: "medium", color: { argb: XL.info } },
            bottom: { style: "medium", color: { argb: XL.info } },
            left: { style: "thin", color: { argb: XL.info } },
            right: { style: "thin", color: { argb: XL.info } },
          };
        });
        totRow.getCell("name").alignment = { horizontal: "left", vertical: "middle" };
        MONEY_KEYS.forEach((k) => {
          totRow.getCell(k).numFmt = MONEY_FMT;
        });

        // ── Worker count sub-label ────────────────────────────────────────────
        const rCount = ws.addRow([`${rows.length} worker${rows.length !== 1 ? "s" : ""}`]);
        rCount.getCell(1).font = { size: 9, italic: true, color: { argb: XL.muted } };
        ws.mergeCells(rCount.number, 1, rCount.number, NUM_COLS);

        // ── Freeze pane below header ──────────────────────────────────────────
        ws.views = [{ state: "frozen", ySplit: hdr.number, activeCell: "A" + (hdr.number + 1) }];

        // ── Stream out ───────────────────────────────────────────────────────
        await sendFinancialReport(res, wb, `Payroll_${periodStart}_${periodEnd}.xlsx`, identity.appearance, [
          { name: "Payroll", headerRow: hdr.number },
        ]);
      } catch (err) {
        logger.error("preview-excel error", { error: err });
        if (!res.headersSent) sendHttpError(res, err);
      }
    }
  );
}
