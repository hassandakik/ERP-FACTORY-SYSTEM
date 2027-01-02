import { sql } from "drizzle-orm";
import { factoryLocalDate } from "@shared/factoryLocalDate";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import type { DbTransaction } from "../../db";

import { BEIRUT_FACTORY_ID, FIRST_AUTOMATIC_DAY } from "@shared/beirutAttendance";
import { NO_SCAN_NOTE, FACE_VERIFY_MODE } from "./automaticAbsence";
export { BEIRUT_FACTORY_ID, FACE_VERIFY_MODE };

// Called under the authenticated device lock. Polls also recover a scan when the
// payroll link was added later that day. The original scan survives unchanged.
export async function recordFacePresence(
  tx: Pick<DbTransaction, "execute">,
  device: { companyId: number; id: number; timezone: string },
  now: Date
) {
  if (device.companyId !== BEIRUT_FACTORY_ID || device.timezone !== PRESSING_TIME_ZONE) return;
  const today = factoryLocalDate(now);
  if (today < FIRST_AUTOMATIC_DAY) return;
  // A manual absence wins over old, replayed or delayed evidence. Only a
  // same-day face scan both made and received after the edit can replace it.
  await tx.execute(sql`
    WITH eligible AS MATERIALIZED (
      SELECT s.id, s.company_id, s.occurred_at, s.received_at, m.worker_id, m.employee_id, s.device_local_at::date AS day
      FROM factory_attendance_scan_events s
      JOIN factory_attendance_device_people m ON m.company_id=s.company_id AND m.device_id=s.device_id
        AND m.device_user_id=s.device_user_id AND m.active
      LEFT JOIN factory_workers w ON w.company_id=m.company_id AND w.id=m.worker_id AND w.active
      LEFT JOIN employees e ON e.company_id=m.company_id AND e.id=m.employee_id AND e.active
        AND e.deleted_at IS NULL AND e.employee_type='Employee'
      WHERE s.company_id=${device.companyId} AND s.device_id=${device.id}
        AND s.device_timezone=${PRESSING_TIME_ZONE} AND s.verify_mode=${FACE_VERIFY_MODE} AND s.processed_at IS NULL
        AND s.device_local_at >= ${FIRST_AUTOMATIC_DAY}::date AND s.device_local_at < ${today}::date + 1
        AND s.device_local_at::date >= (m.created_at AT TIME ZONE ${PRESSING_TIME_ZONE})::date
        AND ((w.id IS NOT NULL AND m.employee_id IS NULL
          AND (w.contract_start_date IS NULL OR w.contract_start_date <= s.device_local_at::date)
          AND (w.contract_end_date IS NULL OR w.contract_end_date >= s.device_local_at::date))
          OR (e.id IS NOT NULL AND m.worker_id IS NULL AND (e.join_date IS NULL OR e.join_date <= s.device_local_at::date)))
        AND NOT EXISTS (SELECT 1 FROM factory_attendance_shift_days d
          WHERE d.company_id=s.company_id AND d.work_date=s.device_local_at::date
            AND (d.worker_id=m.worker_id OR d.employee_id=m.employee_id)
            AND (d.approved_at IS NOT NULL OR d.approval IS NOT NULL))
        AND NOT EXISTS (SELECT 1 FROM factory_payrolls p WHERE p.company_id=s.company_id
          AND p.worker_id=m.worker_id AND s.device_local_at::date BETWEEN p.period_start AND p.period_end)
    ), workers AS (
      INSERT INTO factory_attendance (company_id,worker_id,attendance_date,status)
      SELECT DISTINCT company_id,worker_id,day,'Present' FROM eligible WHERE worker_id IS NOT NULL
      ORDER BY worker_id,day
      ON CONFLICT (worker_id,attendance_date) DO UPDATE SET status='Present', notes=NULLIF(factory_attendance.notes, ${NO_SCAN_NOTE}), updated_at=now()
      WHERE factory_attendance.company_id=excluded.company_id AND factory_attendance.status='Absent'
        AND (factory_attendance.notes=${NO_SCAN_NOTE} OR EXISTS (
          SELECT 1 FROM eligible scan
          WHERE scan.company_id=factory_attendance.company_id AND scan.worker_id=factory_attendance.worker_id
            AND scan.day=factory_attendance.attendance_date
            AND scan.occurred_at > (factory_attendance.updated_at AT TIME ZONE 'UTC')
            AND scan.received_at > (factory_attendance.updated_at AT TIME ZONE 'UTC')
        ))
    ), staff AS (
      INSERT INTO employee_attendance (company_id,employee_id,attendance_date,status)
      SELECT DISTINCT company_id,employee_id,day,'Present' FROM eligible WHERE employee_id IS NOT NULL
      ORDER BY employee_id,day
      ON CONFLICT (employee_id,attendance_date) DO UPDATE SET status='Present', notes=NULLIF(employee_attendance.notes, ${NO_SCAN_NOTE})
      WHERE employee_attendance.company_id=excluded.company_id AND employee_attendance.status='Absent'
        AND (employee_attendance.notes=${NO_SCAN_NOTE} OR EXISTS (
          SELECT 1 FROM eligible scan
          WHERE scan.company_id=employee_attendance.company_id AND scan.employee_id=employee_attendance.employee_id
            AND scan.day=employee_attendance.attendance_date
            AND scan.occurred_at > coalesce(employee_attendance.manual_edit_at, employee_attendance.created_at AT TIME ZONE 'UTC')
            AND scan.received_at > coalesce(employee_attendance.manual_edit_at, employee_attendance.created_at AT TIME ZONE 'UTC')
        ))
    )
    UPDATE factory_attendance_scan_events s SET processed_at=now()
    FROM eligible a WHERE s.company_id=a.company_id AND s.id=a.id AND s.processed_at IS NULL
  `);
}
