import { createCompanyPdf } from "../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import { drawCompanyHeading, streamPdf } from "../../lib/pdfDocument";
import { createPdfTable } from "../../lib/pdfTable";
import { registerMachineAttendanceRoutes } from "./machineAttendanceRoutes";
import { registerAttendanceDeviceManagement } from "./attendanceDeviceManagementRoutes";
import type { Database } from "../../db";
import { parseId } from "../../lib/parseId";
import { sendHttpError } from "../../lib/httpHandlers";
import type { Express, Request, Response, RequestHandler } from "express";
import { eq, and, inArray, gte, lte } from "drizzle-orm";
import { factoryAttendance, factoryWorkers } from "@shared/schema";
import { registerFactoryAttendanceDailyRoutes, getFactoryCompanyId } from "./registerFactoryAttendanceDailyRoutes";

export function registerFactoryAttendanceRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  registerAttendanceDeviceManagement(app, requireAuth, db);
  registerMachineAttendanceRoutes(app, requireAuth, db);
  registerFactoryAttendanceDailyRoutes(app, requireAuth, db);

  // GET /api/factory/attendance/worker/:workerId?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
  // Returns all attendance records for a single worker across a date range.
  app.get("/api/factory/attendance/worker/:workerId", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company" });

      const workerId = parseId(req.params.workerId);

      if (workerId === null) return res.status(400).json({ message: "Invalid id" });
      if (!workerId || isNaN(workerId)) return res.status(400).json({ message: "Invalid workerId" });

      const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };
      if (!startDate || !endDate) return res.status(400).json({ message: "startDate and endDate are required" });

      const records = await db
        .select()
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            eq(factoryAttendance.workerId, workerId),
            gte(factoryAttendance.attendanceDate, startDate),
            lte(factoryAttendance.attendanceDate, endDate)
          )
        )
        .orderBy(factoryAttendance.attendanceDate);

      res.json(records);
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  // GET /api/factory/attendance/range?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
  // Returns all workers + all attendance records for a date range (for range export)
  app.get("/api/factory/attendance/range", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company" });

      const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };
      if (!startDate || !endDate) return res.status(400).json({ message: "startDate and endDate are required" });

      // Include ALL workers (active + inactive) — the frontend will split them
      // across two sheets in the Excel export.
      const workers = await db
        .select({
          id: factoryWorkers.id,
          fullName: factoryWorkers.fullName,
          employeeCode: factoryWorkers.employeeCode,
          department: factoryWorkers.department,
          position: factoryWorkers.position,
          shiftType: factoryWorkers.shiftType,
          active: factoryWorkers.active,
        })
        .from(factoryWorkers)
        .where(eq(factoryWorkers.companyId, companyId))
        .orderBy(factoryWorkers.fullName);

      if (workers.length === 0) return res.json({ workers: [], attendance: [] });

      const workerIds = workers.map((w) => w.id);

      const attendance = await db
        .select()
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            gte(factoryAttendance.attendanceDate, startDate),
            lte(factoryAttendance.attendanceDate, endDate),
            inArray(factoryAttendance.workerId, workerIds)
          )
        )
        .orderBy(factoryAttendance.attendanceDate);

      res.json({ workers, attendance });
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  // GET /api/factory/attendance/pdf?date=YYYY-MM-DD&shift=
  app.get("/api/factory/attendance/pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company" });

      const { date, shift } = req.query as { date?: string; shift?: string };
      if (!date) return res.status(400).json({ message: "date is required" });

      const workers = await db
        .select({
          id: factoryWorkers.id,
          fullName: factoryWorkers.fullName,
          employeeCode: factoryWorkers.employeeCode,
          department: factoryWorkers.department,
        })
        .from(factoryWorkers)
        .where(and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.active, true)))
        .orderBy(factoryWorkers.fullName);

      const workerIds = workers.map((w) => w.id);

      const existing =
        workerIds.length > 0
          ? await db
              .select()
              .from(factoryAttendance)
              .where(
                and(
                  eq(factoryAttendance.companyId, companyId),
                  eq(factoryAttendance.attendanceDate, date),
                  inArray(factoryAttendance.workerId, workerIds)
                )
              )
          : [];

      const attendanceMap: Record<number, string> = {};
      for (const a of existing) attendanceMap[a.workerId] = a.status;

      const rows = workers.map((w) => ({
        ...w,
        status: attendanceMap[w.id] || "—",
      }));

      const present = rows.filter((r: { status: string }) => r.status === "Present").length;
      const absent = rows.filter((r: { status: string }) => r.status === "Absent").length;
      const other = rows.filter(
        (r: { status: string }) => r.status !== "Present" && r.status !== "Absent" && r.status !== "—"
      ).length;
      const unmarked = rows.filter((r: { status: string }) => r.status === "—").length;

      const doc = await createCompanyPdf(companyId, { margin: 40, size: "A4" });
      streamPdf(res, doc, `attendance-${date}.pdf`);

      // Title
      drawCompanyHeading(doc);
      doc.fontSize(18).font("Helvetica-Bold").text("Attendance Report", { align: "center" });
      doc.moveDown(0.3);
      const resolveShiftShift = () => `Date: ${date}${shift ? `   Shift: ${shift}` : ""}`;
      doc.fontSize(11).font("Helvetica").text(resolveShiftShift(), { align: "center" });
      doc.moveDown(0.8);
      // Summary
      doc.fontSize(10).font("Helvetica-Bold");
      const summaryY = doc.y;
      doc.text(`Total Workers: ${rows.length}`, 40, summaryY);
      doc.text(`Present: ${present}`, 160, summaryY);
      doc.text(`Absent: ${absent}`, 250, summaryY);
      doc.text(`Other: ${other}`, 330, summaryY);
      doc.text(`Unmarked: ${unmarked}`, 410, summaryY);
      doc.moveDown(1.2);

      drawAttendanceTable(doc, rows);
      doc.end();
    } catch (err: unknown) {
      if (!res.headersSent) sendHttpError(res, err);
    }
  });
}

interface AttendanceReportRow {
  fullName: string | null;
  employeeCode: string | null;
  department: string | null;
  status: string;
}

function drawAttendanceTable(doc: PDFKit.PDFDocument, rows: AttendanceReportRow[]) {
  const table = createPdfTable(doc, {
    columns: [
      { header: "Worker Name", width: 160 },
      { header: "Employee Code", width: 100 },
      { header: "Department", width: 90 },
      { header: "Status", width: 165 },
    ],
    fontSize: 9,
    rowHeight: 16,
    color: PDF.ink,
    header: { fill: PDF.panel, height: 18 },
    stripe: PDF.panel,
  });
  const statusColors = new Map([
    ["Present", PDF.success],
    ["Absent", PDF.danger],
    ["Late", PDF.warning],
  ]);
  for (const row of rows) {
    table.row([
      row.fullName || "",
      row.employeeCode || "—",
      row.department || "—",
      { text: row.status, color: statusColors.get(row.status) ?? PDF.ink },
    ]);
  }
}
