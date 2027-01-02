import { it, expect } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../server/db";
import { recordFacePresence } from "../server/services/factory-attendance/facePresence";

it("only a newer same-day face scan reverses a manual absence, preserving notes", async () => {
  await db.transaction(async (tx) => {
    // Isolate the fixed tenant and clock from actual company data.
    await tx.execute(sql`
   CREATE TEMP TABLE factory_attendance_scan_events (LIKE public.factory_attendance_scan_events INCLUDING DEFAULTS) ON COMMIT DROP;
   CREATE TEMP TABLE factory_attendance_device_people(company_id int,device_id int,device_user_id text,worker_id int,employee_id int,active boolean,created_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE factory_workers(company_id int,id int,active boolean,contract_start_date date,contract_end_date date) ON COMMIT DROP;
   CREATE TEMP TABLE employees(company_id int,id int,active boolean,deleted_at timestamptz,employee_type text,join_date date) ON COMMIT DROP;
   CREATE TEMP TABLE factory_attendance_shift_days(company_id int,worker_id int,employee_id int,work_date date,approved_at timestamptz,approval jsonb) ON COMMIT DROP;
   CREATE TEMP TABLE factory_payrolls(company_id int,worker_id int,period_start date,period_end date) ON COMMIT DROP;
   CREATE TEMP TABLE factory_attendance(company_id int,worker_id int,attendance_date date,status text,updated_at timestamp,notes text,unique(worker_id,attendance_date)) ON COMMIT DROP;
   CREATE TEMP TABLE employee_attendance(company_id int,employee_id int,attendance_date date,status text,created_at timestamp,manual_edit_at timestamptz,notes text,unique(employee_id,attendance_date)) ON COMMIT DROP;
   INSERT INTO factory_workers VALUES(12,1,true);
   INSERT INTO employees VALUES(12,1,true,null,'Employee');
   INSERT INTO factory_attendance_device_people VALUES(12,1,'1',1,null,true,'2027-01-01'),(12,1,'2',null,1,true,'2027-01-01');
   INSERT INTO factory_attendance VALUES(12,1,'2027-01-04','Absent','2027-01-04 08:00','keep');
   INSERT INTO employee_attendance VALUES(12,1,'2027-01-04','Absent','2027-01-04 05:00','2027-01-04 08:00Z','keep');
   `);
    const process = () =>
      recordFacePresence(tx, { companyId: 12, id: 1, timezone: "Asia/Beirut" }, new Date("2027-01-04T12:00Z"));
    const statuses = async () =>
      (
        await tx.execute(
          sql`SELECT status,notes FROM factory_attendance UNION ALL SELECT status,notes FROM employee_attendance`
        )
      ).rows;
    async function scan(hour: number) {
      await tx.execute(sql`
      INSERT INTO factory_attendance_scan_events(id,company_id,device_id,location_id,device_user_id,device_timezone,device_local_at,occurred_at,received_at,punch_state,verify_mode,work_code)
      SELECT ${hour}::int*10+i,12,1,1,i::text,'Asia/Beirut',t AT TIME ZONE 'Asia/Beirut',t,'2027-01-04 11:00Z',255,15,'0'
      FROM generate_series(1,2) i CROSS JOIN (SELECT timestamptz '2027-01-04 00:00Z'+${hour}::int*interval '1 hour' t) h`);
      await process();
    }
    await scan(7);
    expect(await statuses()).toEqual(Array(2).fill({ status: "Absent", notes: "keep" }));
    await scan(9);
    await process();
    expect(await statuses()).toEqual(Array(2).fill({ status: "Present", notes: "keep" }));
  });
});
