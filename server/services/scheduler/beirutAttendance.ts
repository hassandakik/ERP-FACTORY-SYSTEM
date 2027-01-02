import { BEIRUT_FACTORY_ID } from "@shared/beirutAttendance";
import { db } from "../../db";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { closeBeirutAttendance } from "../factory-attendance/automaticAbsence";

export async function runBeirutAttendanceClose() {
  await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(BEIRUT_FACTORY_ID), () =>
    closeBeirutAttendance(db, new Date())
  );
}
