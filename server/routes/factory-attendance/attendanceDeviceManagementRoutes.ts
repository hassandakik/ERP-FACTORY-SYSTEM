import type { Express, Request, Response, RequestHandler } from "express";
import { z } from "zod";
import { attendanceDeviceAction, FACTORY_ATTENDANCE_DEVICE_PATH } from "@shared/factoryAttendanceDeviceContract";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireRole } from "../../auth";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { pcLocalMode } from "../../offline/pcLocal/pcLocalMode";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  AttendanceDeviceError,
  type AttendanceDatabase,
  getActiveFactoryType,
  changeAttendanceDevice,
  loadAttendanceDevices,
} from "../../services/factory-attendance/deviceManagement";
import { sendHttpError } from "../../lib/httpHandlers";

const listInput = {
  query: z.strictObject({
    companyId: z.coerce.number().int().positive(),
    deviceId: z.coerce.number().int().nonnegative().optional(),
    q: z.string().max(80).optional(),
    offset: z.coerce.number().int().nonnegative().max(100_000).optional(),
  }),
};
const actionInput = { body: attendanceDeviceAction };

export async function factoryAdmin(db: AttendanceDatabase, req: Request, expectedCompanyId: number) {
  if (pcLocalMode()) return null;
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== expectedCompanyId ||
    !hasRolePermission(context.role, "company.privileged") ||
    context.assignedLocationId != null
  ) {
    return null;
  }
  const companyType = await getActiveFactoryType(db, context.companyId);
  return companyType ? { ...context, companyType } : null;
}

function sendError(res: Response, error: unknown) {
  if (error instanceof AttendanceDeviceError) return res.status(error.status).json({ message: error.message });
  return sendHttpError(res, error, { message: "Attendance device request failed. No unconfirmed changes were saved." });
}

export function registerAttendanceDeviceManagement(app: Express, requireAuth: RequestHandler, db: AttendanceDatabase) {
  app.get(
    FACTORY_ATTENDANCE_DEVICE_PATH,
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(listInput),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { query } = validatedInput(req, listInput);
        const context = await factoryAdmin(db, req, query.companyId);
        if (!context) return res.status(403).json({ message: "Full Factory administrator access required" });
        return res.json(
          await loadAttendanceDevices(db, context.companyId, query.deviceId ?? 0, query.q ?? "", query.offset ?? 0)
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    FACTORY_ATTENDANCE_DEVICE_PATH,
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(actionInput),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { body } = validatedInput(req, actionInput);
        const context = await factoryAdmin(db, req, body.companyId);
        if (!context) return res.status(403).json({ message: "Full Factory administrator access required" });
        return res.json(
          await changeAttendanceDevice(
            db,
            context.companyId,
            context.companyType,
            {
              userId: context.userId,
              username: String((req.user as { username?: string } | undefined)?.username ?? context.userId),
            },
            body
          )
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
}
