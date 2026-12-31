import { rentalPeriodDates } from "./contractBillingSchedule";
import { XL } from "@shared/reportColors";
import { sendFinancialReport } from "../../../services/companyReportWorkbook";
import { loadFileDates, type FileDates } from "../../../lib/fileDates";
import { solidFill } from "../../../lib/excelSheet";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
/**
 * rentalUnitsContractsRoutes: RentalStatementExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { RentalRoutesContext } from "./_helpers";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { buildSafeFilename } from "../../../lib/contentDisposition";
import type ExcelJS from "exceljs";
import { getCompanyId, monthlyLedgerRowsForRead } from "../shared";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, desc } from "drizzle-orm";
import { propertyUnits, propertyContracts, propertyPayments } from "@shared/schema";
import { parseId } from "../../../lib/parseId";
import { loadFormerRentalStatement } from "../../../services/rental/formerTenantReads";
import { sendFormerRentalWorkbook } from "./formerTenantExport";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Worksheet } from "exceljs";

// This statement's existing monetary columns report USD.
const moneyFmt = excelNumberFormat("money", { currencyCode: "USD" });

const MONTH_LABELS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TITLE_FONT = { bold: true, size: 14 };
const HEADER_FONT = { bold: true, size: 10 };
const BODY_FONT = { size: 10 };
const GRAY_FILL: ExcelJS.Fill = solidFill(XL.panel);
const BLUE_FILL: ExcelJS.Fill = solidFill(XL.info);
const TOTAL_FILL: ExcelJS.Fill = solidFill(XL.panel);

function statementPeriodLabel(
  contract: typeof propertyContracts.$inferSelect,
  year: number,
  month: number,
  fileDates: FileDates,
  suffix = ""
) {
  const dates = rentalPeriodDates(contract, year, month);
  const label = `${MONTH_LABELS[month]} ${year}${suffix}`;
  return dates.periodStart && dates.periodEnd
    ? `${label}\n${fileDates.day(dates.periodStart)} – ${fileDates.day(dates.periodEnd)}`
    : label;
}

const fmtNum = (v: unknown) => Number(v || 0);

/** The title, the lease details and the headings of the monthly table. */
function addStatementHeader(
  ws: Worksheet,
  unit: typeof propertyUnits.$inferSelect,
  contract: typeof propertyContracts.$inferSelect,
  fileDates: FileDates
) {
  // Title row
  const titleRow = ws.addRow(["RENTAL STATEMENT", "", "", "", ""]);
  ws.mergeCells(`A${titleRow.number}:E${titleRow.number}`);
  titleRow.getCell(1).font = { ...TITLE_FONT, color: { argb: XL.white } };
  titleRow.getCell(1).fill = BLUE_FILL;
  titleRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  titleRow.height = 28;

  // Info rows
  const addInfo = (label: string, value: string) => {
    const r = ws.addRow([label, value, "", "", ""]);
    ws.mergeCells(`B${r.number}:E${r.number}`);
    r.getCell(1).font = { bold: true, size: 10 };
    r.getCell(2).font = BODY_FONT;
    r.getCell(1).fill = GRAY_FILL;
    r.height = 16;
  };
  addInfo("Unit", `${unit.locationGroup} / ${unit.unitNumber}`);
  addInfo("Tenant", contract.tenantName);
  addInfo("Start Date", fileDates.day(contract.startDate));
  addInfo(
    "Monthly Rent",
    `$${fmtNum(contract.rentalAmount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  );
  if (contract.guaranteeAmount && Number(contract.guaranteeAmount) > 0) {
    addInfo(
      "Guarantee",
      `$${fmtNum(contract.guaranteeAmount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    );
  }
  ws.addRow([]);
  // Table header
  const hdr = ws.addRow(["Month", "Expected ($)", "Paid ($)", "Outstanding ($)", "Notes"]);
  hdr.eachCell((c) => {
    c.font = { ...HEADER_FONT, color: { argb: XL.white } };
    c.fill = BLUE_FILL;
    c.alignment = { horizontal: "center" };
    c.border = { bottom: { style: "thin", color: { argb: XL.faint } } };
  });
  hdr.height = 18;
  return hdr;
}

export function registerRentalStatementExportRoutes(app: Express, ctx: RentalRoutesContext) {
  const { module, urlPrefix, tag } = ctx;
  // ── STATEMENT EXCEL EXPORT ──
  app.get(`${urlPrefix}/units/:id/statement/export`, requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const unitId = parseId(req.params.id);
      if (unitId === null) return res.status(400).json({ message: "Invalid id" });

      if (module === "PROPERTIES" && req.query.formerContractId !== undefined) {
        const contractId = parseId(req.query.formerContractId);
        if (contractId === null) return res.status(400).json({ message: "Invalid former contract id" });
        const former = await loadFormerRentalStatement(companyId, unitId, contractId);
        if (!former) return res.status(404).json({ message: "Former contract not found" });
        return await sendFormerRentalWorkbook(res, former, companyId);
      }

      const [unit] = await db
        .select()
        .from(propertyUnits)
        .where(
          and(eq(propertyUnits.id, unitId), eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module))
        );
      if (!unit) return res.status(404).json({ message: "Unit not found" });

      const [contract] = await db
        .select()
        .from(propertyContracts)
        .where(
          and(
            eq(propertyContracts.companyId, companyId),
            eq(propertyContracts.module, module),
            eq(propertyContracts.unitId, unitId),
            eq(propertyContracts.status, "ACTIVE")
          )
        );
      if (!contract) return res.status(404).json({ message: "No active contract" });

      // Phase 19 (B), PE2: read only (it created and updated monthly rows).
      const ledger = await monthlyLedgerRowsForRead(contract.id);
      const allPaymentsExport = await db
        .select()
        .from(propertyPayments)
        .where(eq(propertyPayments.contractId, contract.id))
        .orderBy(desc(propertyPayments.paymentDate));
      const payments = allPaymentsExport.filter(
        (p) =>
          p.ledgerRowId !== null &&
          !((p.notes ?? "").includes("[Guarantee release]") || (p.notes ?? "").includes("[Guarantee Received]"))
      );
      const guaranteePaymentsExport = allPaymentsExport.filter(
        (p) =>
          p.ledgerRowId === null ||
          (p.notes ?? "").includes("[Guarantee release]") ||
          (p.notes ?? "").includes("[Guarantee Received]")
      );

      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "Rental Management";
      wb.created = new Date();

      const ws = wb.addWorksheet("Statement");
      ws.pageSetup = {
        paperSize: 9,
        orientation: "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.5, right: 0.5, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
      };

      ws.columns = [
        { key: "month", width: 32 },
        { key: "expected", width: 16 },
        { key: "paid", width: 16 },
        { key: "outstanding", width: 16 },
        { key: "notes", width: 28 },
      ];

      const fileDates = await loadFileDates(req.session.userId);
      const hdr = addStatementHeader(ws, unit, contract, fileDates);
      // Data rows — only count expected for months up to today so advance payments show as credit
      const nowDate = new Date();
      const nowYear = nowDate.getUTCFullYear();
      const nowMonth = nowDate.getUTCMonth() + 1;
      let totalExpected = 0,
        totalPaid = 0;
      for (const row of ledger) {
        const resolveIsFutureRow = () => row.year > nowYear || (row.year === nowYear && row.month > nowMonth);
        const isFutureRow = resolveIsFutureRow();
        const resolveExp = () => (isFutureRow ? 0 : fmtNum(row.expectedAmount));
        const exp = resolveExp();
        const paid = fmtNum(row.paidAmount);
        const out = exp - paid;
        totalExpected += exp;
        totalPaid += paid;
        const monthLabel = statementPeriodLabel(
          contract,
          row.year,
          row.month,
          fileDates,
          isFutureRow ? " (prepaid)" : ""
        );
        const resolveMonthLabelFutureExp = () => [monthLabel, isFutureRow ? "" : exp, paid, out, row.notes || ""];
        const r = ws.addRow(resolveMonthLabelFutureExp());
        r.getCell(1).font = BODY_FONT;
        r.getCell(1).alignment = { wrapText: true, vertical: "middle" };
        r.getCell(2).font = BODY_FONT;
        r.getCell(2).numFmt = moneyFmt;
        r.getCell(2).alignment = { horizontal: "right" };
        r.getCell(3).font = BODY_FONT;
        r.getCell(3).numFmt = moneyFmt;
        r.getCell(3).alignment = { horizontal: "right" };
        r.getCell(4).numFmt = moneyFmt;
        r.getCell(4).alignment = { horizontal: "right" };
        const resolveArgb = () => (out > 0 ? XL.danger : out < 0 ? XL.success : XL.muted);
        r.getCell(4).font = { ...BODY_FONT, color: { argb: resolveArgb() } };
        r.getCell(5).font = { ...BODY_FONT, color: { argb: XL.muted } };
        r.height = 30;
      }
      // Totals row
      const balance = totalExpected - totalPaid;
      const tot = ws.addRow(["TOTALS", totalExpected, totalPaid, balance, ""]);
      tot.eachCell((c, i) => {
        c.font = { bold: true, size: 10 };
        c.fill = TOTAL_FILL;
        if (i >= 2 && i <= 4) {
          c.numFmt = moneyFmt;
          c.alignment = { horizontal: "right" };
        }
        if (i === 4)
          c.font = {
            bold: true,
            size: 10,
            color: { argb: balance > 0 ? XL.danger : balance < 0 ? XL.success : XL.ink },
          };
      });
      tot.height = 18;
      if (contract.statementNote) {
        ws.addRow([]);
        const nr = ws.addRow(["NOTE:", contract.statementNote, "", "", ""]);
        ws.mergeCells(`B${nr.number}:E${nr.number}`);
        nr.getCell(1).font = { bold: true, size: 10 };
        nr.getCell(2).font = { italic: true, size: 10 };
        nr.getCell(2).alignment = { wrapText: true, vertical: "top" };
        nr.height = Math.max(18, Math.ceil(contract.statementNote.length / 60) * 15);
      }

      const addPaymentSection = (title: string, rows: typeof payments, showPeriod = true) => {
        if (rows.length === 0) return;
        ws.addRow([]);
        const ph = ws.addRow([title, "", "", "", ""]);
        ws.mergeCells(`A${ph.number}:E${ph.number}`);
        ph.getCell(1).font = { bold: true, size: 10 };
        ph.getCell(1).fill = GRAY_FILL;
        ph.height = 16;

        const ph2 = ws.addRow(["Date", "For", "Amount ($)", "Notes", ""]);
        ph2.eachCell((c) => {
          c.font = HEADER_FONT;
          c.fill = GRAY_FILL;
        });
        ph2.height = 15;

        for (const p of rows) {
          const r = ws.addRow([
            fileDates.day(p.paymentDate),
            showPeriod
              ? statementPeriodLabel(contract, p.forYear, p.forMonth, fileDates)
              : `${MONTH_LABELS[p.forMonth]} ${p.forYear}`,
            Number(p.amount || 0),
            p.notes || "",
            "",
          ]);
          r.getCell(2).alignment = { wrapText: true, vertical: "middle" };
          r.getCell(3).numFmt = moneyFmt;
          r.getCell(3).alignment = { horizontal: "right" };
          r.height = showPeriod ? 45 : 15;
        }
      };

      addPaymentSection("RENT PAYMENT HISTORY", payments);
      addPaymentSection("GUARANTEE / DEPOSIT ACTIVITY", guaranteePaymentsExport, false);

      const filename = buildSafeFilename(["Rental", unit.unitNumber, contract.tenantName], "xlsx");
      await sendFinancialReport(res, wb, filename, companyId, [{ name: "Statement", headerRow: hdr.number }]);
    } catch (e: unknown) {
      logger.error(`${tag} statement export:`, { error: e });
      if (!res.headersSent) sendHttpError(res, e);
    }
  });
}
