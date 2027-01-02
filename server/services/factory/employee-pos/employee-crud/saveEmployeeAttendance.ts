import { manualAttendanceNote } from "../../../factory-attendance/automaticAbsence";
import { db } from "../../../../db";
import { sql } from "drizzle-orm";
import { logAudit } from "../../../helpers/auditWriteAdapter";
import type { AttendanceApprover } from "../../attendanceEditPolicy";

interface SaveEmployeeAttendanceInput {
  records: { employeeId: number; attendanceDate: string; status: string; notes?: string }[];
  approvedBy: AttendanceApprover | null;
  companyId: number;
  requesterId: string;
  requesterName: string;
}

export function saveEmployeeAttendance({
  records,
  approvedBy,
  companyId,
  requesterId,
  requesterName,
}: SaveEmployeeAttendanceInput) {
  return db.transaction(async (tx) => {
    for (const record of records) {
      const beforeRows = approvedBy
        ? await tx.execute(sql`
            SELECT id, status, notes FROM employee_attendance
            WHERE company_id = ${companyId} AND employee_id = ${record.employeeId}
              AND attendance_date = ${record.attendanceDate}
            LIMIT 1
          `)
        : null;
      const before = (beforeRows?.rows as Array<{ id: number; status: string; notes: string | null }> | undefined)?.[0];
      await tx.execute(sql`
            INSERT INTO employee_attendance (company_id, employee_id, attendance_date, status, notes, manual_edit_at)
            VALUES (${companyId}, ${record.employeeId}, ${record.attendanceDate}, ${record.status}, ${manualAttendanceNote(companyId, record.notes)}, clock_timestamp())
            ON CONFLICT (employee_id, attendance_date) DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes, manual_edit_at = clock_timestamp()
          `);
      if (
        approvedBy &&
        (!before || before.status !== record.status || (before.notes || null) !== (record.notes || null))
      ) {
        await logAudit(
          {
            userId: requesterId,
            username: requesterName,
            companyId,
            action: "update",
            tableName: "employee_attendance",
            recordId: before?.id ?? null,
            recordIdentifier: `${record.employeeId}:${record.attendanceDate}`,
            changes: {
              status: { old: before?.status ?? null, new: record.status },
              notes: { old: before?.notes ?? null, new: record.notes || null },
              approvedBy: { new: approvedBy.username },
              approvedByUserId: { new: approvedBy.id },
              authorizationMethod: { new: approvedBy.authorizationMethod },
              attendanceDate: { new: record.attendanceDate },
            },
          },
          tx
        );
      }
    }
  });
}
