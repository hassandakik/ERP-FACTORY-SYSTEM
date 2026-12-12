import type { Express, Request, Response, RequestHandler } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { companies } from "@shared/schema";
import { attendanceDeviceAction, FACTORY_ATTENDANCE_DEVICE_PATH } from "@shared/factoryAttendanceDeviceContract";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireRole } from "../../auth";
import type { Database } from "../../db";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { pcLocalMode } from "../../offline/pcLocal/pcLocalMode";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  AttendanceDeviceError,
  changeAttendanceDevice,
  loadAttendanceDevices,
} from "../../services/factory-attendance/deviceManagement";

const listInput = {
  query: z.strictObject({
    companyId: z.coerce.number().int().positive(),
    deviceId: z.coerce.number().int().nonnegative().optional(),
    q: z.string().max(80).optional(),
    offset: z.coerce.number().int().nonnegative().max(100_000).optional(),
  }),
};
const actionInput = { body: attendanceDeviceAction };

export async function factoryAdmin(db: Database, req: Request, expectedCompanyId: number) {
  if (pcLocalMode()) return null;
  const context = await getActiveCompanyPermissionContext(req);
  if (context.companyId !== expectedCompanyId || !hasRolePermission(context.role, "company.privileged") || context.assignedLocationId != null) {
    return null;
  }
  const [company] = await db.select({ companyType: companies.companyType }).from(companies)
    .where(and(eq(companies.id, context.companyId), eq(companies.active, true))).limit(1);
  if (!company || !["factory", "factory_v2"].includes(company.companyType)) return null;
  return { ...context, companyType: company.companyType };
}

function sendError(res: Response, error: unknown) {
  if (error instanceof AttendanceDeviceError) return res.status(error.status).json({ message: error.message });
  return res.status(500).json({ message: "Attendance device request failed. No unconfirmed changes were saved." });
}

export function registerAttendanceDeviceManagement(app: Express, requireAuth: RequestHandler, db: Database) {
  app.get(FACTORY_ATTENDANCE_DEVICE_PATH, requireAuth, requireRole("Admin", "Owner"), validateRequest(listInput),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { query } = validatedInput(req, listInput);
        const context = await factoryAdmin(db, req, query.companyId);
        if (!context) return res.status(403).json({ message: "Full Factory administrator access required" });
        return res.json(await loadAttendanceDevices(db, context.companyId, query.deviceId ?? 0, query.q ?? "", query.offset ?? 0));
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(FACTORY_ATTENDANCE_DEVICE_PATH, requireAuth, requireRole("Admin", "Owner"), validateRequest(actionInput),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const { body } = validatedInput(req, actionInput);
        const context = await factoryAdmin(db, req, body.companyId);
        if (!context) return res.status(403).json({ message: "Full Factory administrator access required" });
        return res.json(await changeAttendanceDevice(db, context.companyId, context.companyType,
          { userId: context.userId, username: String((req.user as { username?: string } | undefined)?.username ?? context.userId) }, body));
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
}
