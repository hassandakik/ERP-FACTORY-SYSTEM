// Extracted from ./factoryAttendanceRoutes.ts
import type { Database } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { emptyQuery, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { z } from "zod";
import type { Express, Request, Response, RequestHandler } from "express";
import { attendanceApprovalRateLimiter, requireAttendanceEditApproval } from "./factory/attendanceEditPolicy";
import {
  attendanceBatchError,
  attendanceWorkerConflict,
  loadAttendanceSheet,
  saveAttendanceBatch,
  type AttendanceBatchRecord,
} from "./factoryAttendanceDailyBatch";

export function getFactoryCompanyId(req: import("express").Request): number | undefined {
  return req.session.factoryCompanyId || req.session.currentCompanyId;
}

// The handler keeps its own record checks (status values, lengths, dates).
const attendanceBulkInput = {
  query: emptyQuery,
  body: z.strictObject({
    records: z
      .array(
        z.strictObject({
          workerId: z.number(),
          attendanceDate: z.string(),
          shift: z.string().optional(),
          status: z.string(),
          notes: z.string().optional(),
        })
      )
      .optional(),
    adminUsername: z.string().optional(),
    adminPassword: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function registerFactoryAttendanceDailyRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  // GET /api/factory/attendance?date=YYYY-MM-DD&shift=
  // Returns active workers + merged attendance for that date
  app.get("/api/factory/attendance", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company" });

      const { date } = req.query as { date?: string; shift?: string };
      if (!date) return res.status(400).json({ message: "date is required" });

      res.json(await loadAttendanceSheet(db, companyId, date));
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // POST /api/factory/attendance/bulk
  // Upsert attendance records
  app.post(
    "/api/factory/attendance/bulk",
    requireAuth,
    attendanceApprovalRateLimiter,
    validateRequest(attendanceBulkInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company" });

        const { records, adminUsername, adminPassword } = (req.body ?? {}) as {
          records: AttendanceBatchRecord[];
          adminUsername?: string;
          adminPassword?: string;
        };

        const batchError = attendanceBatchError(records);
        if (batchError) return res.status(400).json({ message: batchError });

        // Validate all dates. Earlier attendance requires fresh, company-scoped
        // Admin approval, including when the requester is an Owner.
        const approvedBy = await requireAttendanceEditApproval(
          req,
          res,
          companyId,
          records.map((record) => record.attendanceDate),
          { adminUsername, adminPassword }
        );
        if (approvedBy === undefined) return;

        const conflict = await attendanceWorkerConflict(db, companyId, records);
        if (conflict) return res.status(conflict.status).json({ message: conflict.message });

        const now = new Date();
        const requesterId = String(req.session.userId || req.user?.id || "");
        const requesterName = String((req.user as { username?: string } | undefined)?.username || requesterId);
        await saveAttendanceBatch(db, { companyId, records, approvedBy, requesterId, requesterName, now });

        res.json({ success: true, count: records.length });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
