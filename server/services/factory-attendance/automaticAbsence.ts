import { sql } from "drizzle-orm";
import { BEIRUT_FACTORY_ID, FIRST_AUTOMATIC_DAY } from "@shared/beirutAttendance";
import { factoryLocalDate } from "@shared/factoryLocalDate";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import type { DatabaseOrTransaction } from "../../db";
import { addCalendarDays } from "./machineDayCalculation";

export const FACE_VERIFY_MODE = 15;
// Reserved system note. A manual save relinquishes automatic ownership, even
// when the editor leaves the original note intact.
export const NO_SCAN_NOTE = "Automatic absence (no face scan)";
export function manualAttendanceNote(companyId: number, note?: string | null) {
  return companyId === BEIRUT_FACTORY_ID && note === NO_SCAN_NOTE ? null : note || null;
}

export function closedAttendanceDays(now: Date) {
  const today = factoryLocalDate(now);
  return Array.from({ length: 7 }, (_, i) => addCalendarDays(today, -1 - i)).filter(
    (day) => day >= FIRST_AUTOMATIC_DAY
  );
}

// One statement with unique person/date conflict protection. If a late upload
// races this insert, the face writer can replace only our own automatic absence.
export async function closeBeirutAttendance(db: DatabaseOrTransaction, now: Date) {
  const dates = closedAttendanceDays(now);
  if (!dates.length) return;
  const cid = BEIRUT_FACTORY_ID;
  await db.execute(sql`
 WITH days AS (
   SELECT c.id AS company_id, dt::date AS day
   FROM companies c CROSS JOIN generate_series(${dates.at(-1)}::timestamp,${dates[0]}::timestamp,interval '1 day') dt
   WHERE c.id=${cid} AND c.active AND c.company_type IN ('factory','factory_v2')
 ), roster AS (
   SELECT d.*, w.id AS worker_id, NULL::integer AS employee_id
   FROM days d JOIN factory_workers w ON w.company_id=d.company_id AND w.active
   WHERE (w.created_at AT TIME ZONE 'UTC' AT TIME ZONE ${PRESSING_TIME_ZONE})::date <= d.day
     AND (w.date_joined IS NULL OR w.date_joined<=d.day)
     AND (w.contract_start_date IS NULL OR w.contract_start_date<=d.day)
     AND (w.contract_end_date IS NULL OR w.contract_end_date>=d.day)
     AND NOT EXISTS (SELECT 1 FROM factory_attendance a WHERE a.company_id=d.company_id AND a.worker_id=w.id AND a.attendance_date=d.day)
     AND NOT EXISTS (SELECT 1 FROM factory_payrolls p WHERE p.company_id=d.company_id
       AND p.worker_id=w.id AND d.day BETWEEN p.period_start AND p.period_end)
   UNION ALL
   SELECT d.*, NULL::integer, e.id FROM days d JOIN employees e ON e.company_id=d.company_id
   WHERE e.active AND e.employee_type='Employee' AND e.deleted_at IS NULL
     AND (e.created_at AT TIME ZONE 'UTC' AT TIME ZONE ${PRESSING_TIME_ZONE})::date <= d.day
     AND NOT EXISTS (SELECT 1 FROM employee_attendance a WHERE a.company_id=d.company_id AND a.employee_id=e.id AND a.attendance_date=d.day)
     AND (e.join_date IS NULL OR e.join_date<=d.day)
 ), missing AS MATERIALIZED (
   SELECT r.* FROM roster r
   LEFT JOIN factory_attendance_shift_days sh ON sh.company_id=r.company_id AND sh.work_date=r.day
     AND (sh.worker_id=r.worker_id OR sh.employee_id=r.employee_id)
   WHERE sh.approved_at IS NULL AND sh.approval IS NULL
     AND (sh.day_kind='work' OR (sh.day_kind IS NULL AND extract(isodow FROM r.day)<>7))
     AND NOT EXISTS (
       SELECT 1 FROM factory_attendance_device_people m
       JOIN factory_attendance_scan_events s ON s.company_id=m.company_id AND s.device_id=m.device_id
         AND s.device_user_id=m.device_user_id
       WHERE m.company_id=r.company_id AND (m.worker_id=r.worker_id OR m.employee_id=r.employee_id)
         AND m.active AND (m.created_at AT TIME ZONE ${PRESSING_TIME_ZONE})::date<=r.day
         AND s.device_timezone=${PRESSING_TIME_ZONE} AND s.verify_mode=${FACE_VERIFY_MODE}
         AND s.device_local_at>=r.day AND s.device_local_at<r.day+1
     )
 ), workers AS (
   INSERT INTO factory_attendance(company_id,worker_id,attendance_date,status,notes)
   SELECT company_id,worker_id,day,'Absent',${NO_SCAN_NOTE} FROM missing WHERE worker_id IS NOT NULL
   ORDER BY worker_id,day ON CONFLICT(worker_id,attendance_date) DO NOTHING
 )
 INSERT INTO employee_attendance(company_id,employee_id,attendance_date,status,notes)
 SELECT company_id,employee_id,day,'Absent',${NO_SCAN_NOTE} FROM missing WHERE employee_id IS NOT NULL
 ORDER BY employee_id,day ON CONFLICT(employee_id,attendance_date) DO NOTHING
 `);
}
