/**
 * Attendance terminals over HTTP: registering a device, mapping its PINs to
 * workers and employees, scheduling shifts and reviewing the scans.
 */
import { describe, expect, it } from "vitest";
import type {
  MachineAttendanceReport,
  MachineAttendanceRow,
  MachineScheduleInput,
} from "@shared/factoryMachineAttendanceContract";
import { MACHINE_ATTENDANCE_PATH } from "@shared/factoryMachineAttendanceContract";
import { FACTORY_ATTENDANCE_DEVICE_PATH } from "@shared/factoryAttendanceDeviceContract";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const MONDAY = "2025-12-01";

async function attendanceWorld(world: FactoryWorld) {
  const { one, q, agent, companyId, locationId, tag } = world;
  const worker = (name: string, extra: Record<string, unknown> = {}) => {
    const values = { company_id: companyId, full_name: name, employee_code: `${tag}-${name}`, ...extra };
    const names = Object.keys(values);
    return one(
      `INSERT INTO factory_workers(${names.join(",")}) VALUES(${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
      Object.values(values)
    );
  };
  const employee = (first: string, joined = "2025-01-01") =>
    one(
      `INSERT INTO employees(company_id, code, first_name, last_name, join_date) VALUES($1,$2,$3,'Office',$4) RETURNING id`,
      [companyId, `${tag}-${first}`, first, joined]
    );
  const device = async (body: Record<string, unknown>) =>
    agent.post(FACTORY_ATTENDANCE_DEVICE_PATH).send({ companyId, ...body });
  const registered = await device({
    action: "register",
    locationId,
    serialNumber: `${tag}-SN`,
    name: "Gate",
    model: "V5L",
    timezone: "UTC",
  });
  expect(registered.status, registered.text).toBe(200);
  const deviceId = Number(registered.body.deviceId);
  const view = async (query: Record<string, unknown> = {}) =>
    agent.get(FACTORY_ATTENDANCE_DEVICE_PATH).query({ companyId, ...query });
  const scan = (pin: string, at: string, state: number) =>
    q(
      `INSERT INTO factory_attendance_scan_events(company_id, device_id, device_user_id, location_id, device_timezone,
         device_local_at, occurred_at, punch_state, verify_mode) VALUES($1,$2,$3,$4,'UTC',$5::timestamp,$5::timestamp AT TIME ZONE 'UTC',$6,15)`,
      [companyId, deviceId, pin, locationId, at, state]
    );
  const synced = () =>
    q("UPDATE factory_attendance_devices SET enabled=true, last_seen_at=now(), last_sync_at=now() WHERE id=$1", [
      deviceId,
    ]);
  const schedule = (people: MachineScheduleInput["people"], extra: Partial<MachineScheduleInput> = {}) =>
    agent.post(MACHINE_ATTENDANCE_PATH).send({
      action: "schedule",
      companyId,
      people,
      from: MONDAY,
      to: MONDAY,
      locationId,
      timezone: "UTC",
      shiftName: "Day",
      dayKind: "work",
      weekdays: [1],
      startMinute: 480,
      endMinute: 1020,
      graceMinutes: 10,
      breakMinutes: 60,
      halfDayMinutes: 240,
      replaceUnapproved: false,
      ...extra,
    });
  const report = async (from = MONDAY, to = MONDAY): Promise<MachineAttendanceReport> => {
    const res = await agent.get(MACHINE_ATTENDANCE_PATH).query({ companyId, from, to });
    expect(res.status, res.text).toBe(200);
    return res.body;
  };
  const approve = (rows: MachineAttendanceRow[], approveAbsences = false) =>
    agent.post(MACHINE_ATTENDANCE_PATH).send({
      action: "approve",
      companyId,
      reviews: rows.map((row) => ({ scheduleId: row.id, fingerprint: row.fingerprint })),
      confirmNoMissingUploads: true,
      approveAbsences,
    });
  return { ...world, worker, employee, device, deviceId, view, scan, synced, schedule, report, approve };
}

describe("attendance terminals", () => {
  it("lists the devices, the people to map, their PINs and the PINs nobody owns", async () => {
    await withFactoryWorld(async (world) => {
      const w = await attendanceWorld(world);
      const ada = await w.worker("Ada");
      const ben = await w.employee("Ben");
      expect((await w.view()).body).toMatchObject({ devices: [{ id: w.deviceId, online: false }], people: [] });

      const mappings = [
        { kind: "worker", personId: ada, deviceUserId: "7" },
        { kind: "employee", personId: ben, deviceUserId: "8" },
      ];
      expect((await w.device({ action: "map", deviceId: w.deviceId, mappings })).status).toBe(200);
      const again = await w.device({ action: "map", deviceId: w.deviceId, mappings });
      expect(again.status).toBe(200);
      await w.synced();
      await w.scan("99", "2025-12-01 08:00:00", 0);

      const all = (await w.view({ deviceId: w.deviceId })).body;
      expect(all.devices[0].online).toBe(true);
      expect(all.people).toEqual([
        { id: ada, kind: "worker", name: "Ada", code: `${w.tag}-Ada` },
        { id: ben, kind: "employee", name: "Ben Office", code: `${w.tag}-Ben` },
      ]);
      expect(all.mappings.map((row: { deviceUserId: string }) => row.deviceUserId).sort()).toEqual(["7", "8"]);
      expect(all.unknownPins).toEqual([{ deviceUserId: "99", count: 1 }]);
      const found = (await w.view({ deviceId: w.deviceId, q: "ben" })).body;
      expect(found.people.map((row: { name: string }) => row.name)).toEqual(["Ben Office"]);
      expect((await w.view({ deviceId: w.deviceId, q: "100%" })).body.people).toEqual([]);

      const stolen = await w.device({
        action: "map",
        deviceId: w.deviceId,
        mappings: [{ kind: "employee", personId: ben, deviceUserId: "7" }],
      });
      expect([stolen.status, stolen.body.message]).toEqual([
        409,
        "A device PIN cannot be reassigned or reused after retirement",
      ]);
      const mapping = all.mappings.find((row: { deviceUserId: string }) => row.deviceUserId === "7");
      expect((await w.device({ action: "retire", deviceId: w.deviceId, mappingId: mapping.id })).body).toEqual({
        ok: true,
      });
      const reused = await w.device({ action: "map", deviceId: w.deviceId, mappings: [mappings[0]] });
      expect(reused.status).toBe(409);
      expect((await w.device({ action: "retire", deviceId: w.deviceId, mappingId: 999999999 })).status).toBe(404);
    });
  });

  it("refuses unknown devices, inactive people and users who are not full administrators", async () => {
    await withFactoryWorld(async (world) => {
      const w = await attendanceWorld(world);
      expect((await w.view({ deviceId: 999999999 })).status).toBe(404);
      const gone = await w.employee("Gone");
      await w.q("UPDATE employees SET active=false WHERE id=$1", [gone]);
      const mapped = await w.device({
        action: "map",
        deviceId: w.deviceId,
        mappings: [{ kind: "employee", personId: gone, deviceUserId: "1" }],
      });
      expect(mapped.body.message).toBe("Employee not active in this Factory");
      expect((await w.schedule([{ kind: "employee", personId: gone }])).body.message).toBe(
        "Every selected person must be active in this Factory"
      );
      const other = await w.agent.get(FACTORY_ATTENDANCE_DEVICE_PATH).query({ companyId: w.companyId + 1 });
      expect(other.status).toBe(403);
      const clerk = await w.agentFor("Factory User");
      expect((await clerk.get(MACHINE_ATTENDANCE_PATH).query({ companyId: w.companyId })).status).toBe(403);
    });
  });
});

describe("shift schedules", () => {
  it("refuses periods, times and shifts that cannot be worked", async () => {
    await withFactoryWorld(async (world) => {
      const w = await attendanceWorld(world);
      const people = [{ kind: "worker" as const, personId: await w.worker("Ada") }];
      const refusal = async (extra: Partial<MachineScheduleInput>) => {
        const res = await w.schedule(people, extra);
        return [res.status, res.body.message];
      };
      expect(await refusal({ to: "2025-11-30" })).toEqual([400, "Start date must be before end date"]);
      const times = "Valid timezone and different shift start/end times required";
      expect(await refusal({ timezone: "Mars/Base" })).toEqual([400, times]);
      expect(await refusal({ endMinute: 480 })).toEqual([400, times]);
      const breaks = "Break or half-day threshold exceeds the scheduled shift";
      expect(await refusal({ breakMinutes: 540 })).toEqual([400, breaks]);
      expect((await w.schedule([...people, ...people])).body.message).toBe("Duplicate selected person");

      expect((await w.schedule(people)).status).toBe(200);
      expect((await refusal({}))[1]).toMatch(/^Schedule already exists or was approved for worker:/);
      const tuesdayNight = { from: "2025-12-02", to: "2025-12-02", weekdays: [2] };
      expect((await w.schedule(people, { ...tuesdayNight, startMinute: 60, endMinute: 500 })).status).toBe(200);
      const mondayNight = {
        replaceUnapproved: true,
        startMinute: 1320,
        endMinute: 60,
        breakMinutes: 0,
        halfDayMinutes: 0,
      };
      expect(await refusal(mondayNight)).toEqual([
        409,
        `Overlapping scan windows for worker:${people[0].personId}; use a non-overlapping schedule`,
      ]);
      expect((await w.schedule(people, { replaceUnapproved: true, dayKind: "holiday" })).status).toBe(200);
      const [row] = (await w.report()).rows;
      expect(row.calculation.status).toBe("Holiday");
      const range = await w.agent
        .get(MACHINE_ATTENDANCE_PATH)
        .query({ companyId: w.companyId, from: "2025-10-01", to: MONDAY });
      expect([range.status, range.body.message]).toEqual([400, "Choose a period of no more than 31 days"]);
    });
  });
});

describe("reviewing machine attendance", () => {
  it("works out the day of each person and records the approved ones as official attendance", async () => {
    await withFactoryWorld(async (world) => {
      const w = await attendanceWorld(world);
      const pay = { base_salary: "30", overtime_rate: "6" };
      const daily = await w.worker("Daily", { ...pay, salary_type: "Daily" });
      const hourly = await w.worker("Hourly", { ...pay, salary_type: "Hourly", hourly_rate: "4" });
      const absent = await w.worker("Absent", { ...pay, salary_type: "Daily" });
      const open = await w.worker("Open");
      const resting = await w.worker("Resting");
      const ben = await w.employee("Ben");
      const pins: Array<["worker" | "employee", number, string]> = [
        ["worker", daily, "1"],
        ["worker", hourly, "2"],
        ["worker", absent, "3"],
        ["worker", open, "4"],
        ["worker", resting, "5"],
        ["employee", ben, "6"],
      ];
      const mappings = pins.map(([kind, personId, deviceUserId]) => ({ kind, personId, deviceUserId }));
      await w.device({ action: "map", deviceId: w.deviceId, mappings });
      await w.synced();
      // Daily: late, three hours overtime capped at the capture window; Hourly: a half day.
      await w.scan("1", "2025-12-01 08:30:00", 0);
      await w.scan("1", "2025-12-01 18:30:00", 1);
      await w.scan("2", "2025-12-01 08:00:00", 0);
      await w.scan("2", "2025-12-01 11:00:00", 1);
      await w.scan("4", "2025-12-01 08:00:00", 0);
      await w.scan("6", "2025-12-01 08:05:00", 0);
      await w.scan("6", "2025-12-01 17:00:00", 1);
      const person = (kind: "worker" | "employee", personId: number) => ({ kind, personId });
      const workers = [daily, hourly, absent, open].map((id) => person("worker", id));
      expect((await w.schedule([...workers, person("employee", ben)])).status).toBe(200);
      expect((await w.schedule([person("worker", resting)], { dayKind: "rest" })).status).toBe(200);

      const before = await w.report();
      const row = (rows: MachineAttendanceRow[], id: number, kind = "worker") => {
        const found = rows.find((item) => item.personId === id && item.kind === kind);
        if (!found) throw new Error("row missing");
        return found;
      };
      expect(row(before.rows, daily)).toMatchObject({
        calculation: { status: "Late", lateMinutes: 30, regularMinutes: 450, overtimeMinutes: 90 },
        dailyEstimate: "30.00",
        hourlyEstimate: null,
        overtimeEstimate: "9.00",
        canApprove: true,
      });
      expect(row(before.rows, hourly)).toMatchObject({
        calculation: { status: "Half Day", regularMinutes: 120 },
        hourlyEstimate: "8.00",
        dailyEstimate: null,
      });
      expect(row(before.rows, absent)).toMatchObject({ calculation: { status: "Absent" }, dailyEstimate: "0.00" });
      expect(row(before.rows, open)).toMatchObject({
        calculation: { status: "Missing punch" },
        canApprove: false,
        approvalBlock: "Shift or device evidence not complete",
      });
      expect(row(before.rows, ben, "employee")).toMatchObject({
        name: "Ben Office",
        calculation: { status: "Present" },
        dailyEstimate: null,
      });

      const ready = before.rows.filter((item) => item.canApprove);
      expect(ready).toHaveLength(5);
      const unconfirmed = await w.approve(ready);
      expect([unconfirmed.status, unconfirmed.body.message]).toEqual([
        409,
        "Absences require explicit confirmation after reconciling all device records",
      ]);
      expect((await w.approve([row(before.rows, open)])).status).toBe(409);
      expect((await w.approve([ready[0], ready[0]])).body.message).toBe("Attendance review not found");
      expect((await w.approve(ready, true)).body).toEqual({ approved: 5, alreadyApproved: 0 });
      expect((await w.approve(ready, true)).body).toEqual({ approved: 0, alreadyApproved: 5 });

      const official = await w.q(
        "SELECT worker_id, status FROM factory_attendance WHERE company_id=$1 ORDER BY worker_id",
        [w.companyId]
      );
      expect(official).toEqual([
        { worker_id: daily, status: "Late" },
        { worker_id: hourly, status: "Half Day" },
        { worker_id: absent, status: "Absent" },
      ]);
      expect(await w.q("SELECT status FROM employee_attendance WHERE employee_id=$1", [ben])).toEqual([
        { status: "Present" },
      ]);
      const audits = await w.q(
        "SELECT count(*)::int AS n FROM audit_log WHERE company_id=$1 AND table_name='factory_attendance_shift_days' AND action='update'",
        [w.companyId]
      );
      expect(audits).toEqual([{ n: 5 }]);

      // Somebody corrects the register by hand: the row shows it and cannot be silently re-approved.
      await w.q("UPDATE factory_attendance SET status='Present' WHERE worker_id=$1", [daily]);
      const after = await w.report();
      expect(row(after.rows, daily)).toMatchObject({ changedAfterApproval: true, officialStatus: "Present" });
      expect(row(after.rows, resting)).toMatchObject({ changedAfterApproval: false, officialStatus: null });
      expect((await w.approve([row(after.rows, daily)])).body.message).toBe(
        "Approved evidence changed; resolve manually"
      );
    });
  });

  it("holds back days with stray scans, other registers, ended contracts or a payroll", async () => {
    await withFactoryWorld(async (world) => {
      const w = await attendanceWorld(world);
      const stray = await w.worker("Stray");
      const manual = await w.worker("Manual");
      const ended = await w.worker("Ended", { contract_end_date: "2025-11-30" });
      const paid = await w.worker("Paid");
      const lateJoiner = await w.employee("Joiner", "2025-12-15");
      const agreed = await w.employee("Agreed");
      const mappings = [
        ...[stray, manual, ended, paid].map((personId, i) => ({ kind: "worker", personId, deviceUserId: `1${i}` })),
        { kind: "employee", personId: lateJoiner, deviceUserId: "20" },
        { kind: "employee", personId: agreed, deviceUserId: "21" },
      ];
      await w.device({ action: "map", deviceId: w.deviceId, mappings });
      await w.synced();
      for (const pin of ["11", "12", "13", "20", "21"]) {
        await w.scan(pin, "2025-12-01 08:00:00", 0);
        await w.scan(pin, "2025-12-01 17:00:00", 1);
      }
      await w.scan("10", "2025-12-01 23:30:00", 0);
      const workers = [stray, manual, ended, paid].map((personId) => ({ kind: "worker" as const, personId }));
      const staff = [lateJoiner, agreed].map((personId) => ({ kind: "employee" as const, personId }));
      expect((await w.schedule([...workers, ...staff])).status).toBe(200);
      await w.q(
        "INSERT INTO factory_attendance(company_id, worker_id, attendance_date, status) VALUES($1,$2,$3,'Absent')",
        [w.companyId, manual, MONDAY]
      );
      await w.q(
        "INSERT INTO employee_attendance(company_id, employee_id, attendance_date, status) VALUES($1,$2,$3,'Present')",
        [w.companyId, agreed, MONDAY]
      );
      await w.q(
        "INSERT INTO factory_payrolls(company_id, worker_id, period_start, period_end) VALUES($1,$2,'2025-12-01','2025-12-31')",
        [w.companyId, paid]
      );
      const { rows } = await w.report();
      const of = (name: string) => rows.filter((item) => item.name.startsWith(name));
      expect(of("Stray")[0].calculation).toMatchObject({
        status: "Needs review",
        issues: ["Punch outside scheduled location/time window"],
      });
      expect(of("Manual")[0].approvalBlock).toBe(
        "Existing manual attendance differs; resolve in the official register"
      );
      expect(of("Ended")[0].approvalBlock).toBe("Person is inactive or outside their contract");
      expect(of("Joiner")[0].approvalBlock).toBe("Person is inactive or outside their contract");
      const payroll = await w.approve(of("Paid"));
      expect(payroll.body.message).toBe(`Existing payroll covers Paid / ${MONDAY}; no changes made`);
      expect((await w.approve(of("Agreed"))).body).toEqual({ approved: 1, alreadyApproved: 0 });
      expect(await w.q("SELECT count(*)::int AS n FROM employee_attendance WHERE employee_id=$1", [agreed])).toEqual([
        { n: 1 },
      ]);
    });
  });

  it("does not call anyone absent while an unknown PIN scanned during the shift", async () => {
    await withFactoryWorld(async (world) => {
      const w = await attendanceWorld(world);
      const ada = await w.worker("Ada");
      await w.device({
        action: "map",
        deviceId: w.deviceId,
        mappings: [{ kind: "worker", personId: ada, deviceUserId: "1" }],
      });
      await w.synced();
      await w.schedule([{ kind: "worker", personId: ada }]);
      await w.scan("404", "2025-12-01 08:01:00", 0);
      const report = await w.report();
      expect(report.rows[0].calculation).toMatchObject({
        status: "Needs review",
        issues: ["Unmapped or retired PIN scans require reconciliation before absence"],
      });
      expect(report.unassignedCount).toBe(1);
      expect(report.unassignedScans).toMatchObject([{ deviceUserId: "404", person: null }]);
    });
  });
});
