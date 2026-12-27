import type { Express, Request, Response, RequestHandler, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import {
  MACHINE_ATTENDANCE_PATH,
  machineAttendanceAction,
  machineDate,
} from "@shared/factoryMachineAttendanceContract";
import { requireRole } from "../../auth";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { clientAddressRateLimitKey } from "../../security/clientAddress";
import { AttendanceDeviceError, type AttendanceDatabase } from "../../services/factory-attendance/deviceManagement";
import { loadMachineAttendanceReport } from "../../services/factory-attendance/machineAttendanceReport";
import { saveMachineSchedule } from "../../services/factory-attendance/machineScheduleService";
import {
  approveMachineAttendance,
  getMachineReviewDates,
} from "../../services/factory-attendance/machineAttendanceApproval";
import { requireAttendanceEditApproval } from "../factory/attendanceEditPolicy";
import { factoryAdmin } from "./attendanceDeviceManagementRoutes";
import { sendHttpError } from "../../lib/httpHandlers";

const listInput = {
  query: z.strictObject({ companyId: z.coerce.number().int().positive(), from: machineDate, to: machineDate }),
};
const actionInput = { body: machineAttendanceAction };
const reviewLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientAddressRateLimitKey,
  skip: (req) => req.body?.action !== "approve",
});
function limitMachineReview(req: Request, res: Response, next: NextFunction) {
  return reviewLimiter(req, res, next);
}
function sendMachineError(res: Response, error: unknown) {
  if (error instanceof AttendanceDeviceError) return res.status(error.status).json({ message: error.message });
  return sendHttpError(res, error, { message: "Machine attendance request failed; refresh before retrying." });
}

export function registerMachineAttendanceRoutes(app: Express, requireAuth: RequestHandler, db: AttendanceDatabase) {
  app.get(
    MACHINE_ATTENDANCE_PATH,
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(listInput),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { query } = validatedInput(req, listInput);
        const context = await factoryAdmin(db, req, query.companyId);
        if (!context) return res.status(403).json({ message: "Full Factory administrator access required" });
        return res.json(await loadMachineAttendanceReport(db, context.companyId, query.from, query.to));
      } catch (error) {
        return sendMachineError(res, error);
      }
    }
  );
  app.post(
    MACHINE_ATTENDANCE_PATH,
    requireAuth,
    requireRole("Admin", "Owner"),
    limitMachineReview,
    validateRequest(actionInput),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { body } = validatedInput(req, actionInput);
        const context = await factoryAdmin(db, req, body.companyId);
        if (!context) return res.status(403).json({ message: "Full Factory administrator access required" });
        const actor = {
          userId: context.userId,
          username: String((req.user as { username?: string } | undefined)?.username ?? context.userId),
        };
        if (body.action === "schedule") {
          return res.json(await saveMachineSchedule(db, context.companyId, context.companyType, actor, body));
        }
        const dates = await getMachineReviewDates(
          db,
          context.companyId,
          body.reviews.map((row) => row.scheduleId)
        );
        const approver = await requireAttendanceEditApproval(req, res, context.companyId, dates, body);
        if (approver === undefined) return;
        return res.json(
          await approveMachineAttendance(db, context.companyId, actor, approver?.id ?? actor.userId, body, dates)
        );
      } catch (error) {
        return sendMachineError(res, error);
      }
    }
  );
}
