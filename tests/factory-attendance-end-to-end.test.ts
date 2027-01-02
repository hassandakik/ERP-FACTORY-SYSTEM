import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "../server/db";
import {
  factoryAttendance,
  factoryAttendanceDevices,
  factoryAttendanceDevicePeople,
  factoryAttendanceScanEvents,
  factoryAttendanceShiftDays,
  factoryPayrolls,
  factoryWorkers,
} from "../shared/schema";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
  runWithDatabaseMaintenanceScope,
} from "../server/services/security/databaseScopeRuntimeContext";
import { changeAttendanceDevice, loadAttendanceDevices } from "../server/services/factory-attendance/deviceManagement";
import {
  saveMachineSchedule,
  lockMachineAttendanceCompany,
} from "../server/services/factory-attendance/machineScheduleService";
import { loadMachineAttendanceReport } from "../server/services/factory-attendance/machineAttendanceReport";
import { approveMachineAttendance } from "../server/services/factory-attendance/machineAttendanceApproval";
import {
  loadApprovedMachinePayroll,
  lockAndVerifyMachinePayroll,
} from "../server/services/payroll/approvedMachinePayroll";
import { defined } from "@shared/defined";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const prefix = "zktphase8";
const date = "2025-12-01";
const serial = "TEST-ZKT-PHASE8";
const path = "/iclock/cdata";
const sample = "0007\t2025-12-01 08:00:00\t0\t15\t0\n0007\t2025-12-01 18:00:00\t1\t15\t0";
const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeDatabase("Factory machine attendance end-to-end on disposable PostgreSQL", () => {
  let ctx: TestContext;
  let worker: typeof factoryWorkers.$inferSelect;
  let deviceId: number;
  let credential: string;
  const actor = () => ({ userId: ctx.userId, username: prefix + "_testuser" });
  const scoped = <T>(work: () => Promise<T>) =>
    runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(ctx.companyId), work);
  const action = async (value: Parameters<typeof changeAttendanceDevice>[4]) =>
    scoped(() => changeAttendanceDevice(db, ctx.companyId, "factory", actor(), value));
  const push = (body: string, token = credential, table = "ATTLOG", https = true) => {
    const call = request(ctx.app)
      .post(path)
      .query({ SN: serial, table })
      .set("Authorization", "Bearer " + token)
      .set("Content-Type", "text/plain");
    if (https) call.set("X-Forwarded-Proto", "https");
    return call.send(body);
  };

  beforeAll(async () => {
    ctx = await seedTestData(prefix);
    [worker] = await scoped(
      async () =>
        await db
          .insert(factoryWorkers)
          .values({
            companyId: ctx.companyId,
            fullName: "Synthetic attendance worker",
            employeeCode: "ZKT-7",
            salaryType: "Daily",
            baseSalary: "30",
            overtimeRate: "6",
            contractStartDate: "2025-01-01",
          })
          .returning()
    );
    const registration = await action({
      action: "register",
      companyId: ctx.companyId,
      locationId: ctx.locationId,
      serialNumber: serial,
      name: "Synthetic device",
      model: "SpeedFace-V5L",
      timezone: "Asia/Beirut",
    });
    if (!("credential" in registration)) throw new Error("Registration failed");
    credential = defined(registration.credential, "new credential");
    deviceId = defined(registration.deviceId, "new device");
    await action({
      action: "map",
      companyId: ctx.companyId,
      deviceId,
      mappings: [{ kind: "worker", personId: worker.id, deviceUserId: "0007" }],
    });
  }, 120000);

  afterAll(async () => {
    try {
      if (ctx)
        await runWithDatabaseMaintenanceScope("disposable attendance test teardown", async () => {
          await db.delete(factoryAttendanceShiftDays).where(eq(factoryAttendanceShiftDays.companyId, ctx.companyId));
          await db.delete(factoryAttendanceScanEvents).where(eq(factoryAttendanceScanEvents.companyId, ctx.companyId));
          await db
            .delete(factoryAttendanceDevicePeople)
            .where(eq(factoryAttendanceDevicePeople.companyId, ctx.companyId));
          await db.delete(factoryAttendanceDevices).where(eq(factoryAttendanceDevices.companyId, ctx.companyId));
          await db.delete(factoryAttendance).where(eq(factoryAttendance.companyId, ctx.companyId));
          await db.delete(factoryWorkers).where(eq(factoryWorkers.companyId, ctx.companyId));
          await cleanupTestData(prefix);
        });
    } finally {
      closeTestServer();
    }
  }, 120000);

  it("rejects insecure, unregistered, disabled and invalid traffic; retries are exact-once", async () => {
    expect((await push(sample)).status).toBe(401);
    await action({ action: "enable", companyId: ctx.companyId, deviceId, enabled: true });
    expect((await push(sample, "0".repeat(64))).status).toBe(401);
    expect((await push(sample, credential, "ATTLOG", false)).status).toBe(401);
    expect((await push("FACE PIN=7 TMP=xyz", credential, "BIODATA")).status).toBe(415);
    expect((await push(sample + "\ninvalid")).status).toBe(400);
    const options = await request(ctx.app)
      .get(path)
      .query({ SN: serial, options: "all" })
      .set("Authorization", "Bearer " + credential)
      .set("X-Forwarded-Proto", "https");
    expect(options.status).toBe(200);
    expect(options.text).toContain("TransFlag=TransData AttLog");
    const first = await push(sample);
    expect(first.status, first.text).toBe(200);
    expect(first.text).toBe("OK: 2");
    expect((await push(sample)).text).toBe("OK: 2");
    const events = await scoped(
      async () =>
        await db
          .select()
          .from(factoryAttendanceScanEvents)
          .where(eq(factoryAttendanceScanEvents.companyId, ctx.companyId))
    );
    expect(events).toHaveLength(2);
    expect(events.every((event) => event.deviceUserId === "0007")).toBe(true);
    expect(events.map((event) => event.occurredAt?.toISOString()).sort()).toEqual([
      "2025-12-01T06:00:00.000Z",
      "2025-12-01T16:00:00.000Z",
    ]);
    expect(
      await scoped(
        async () => await db.select().from(factoryAttendance).where(eq(factoryAttendance.companyId, ctx.companyId))
      )
    ).toHaveLength(0);
  });

  it("requests and receives only authenticated directory IDs and display names", async () => {
    const poll = (token: string) =>
      request(ctx.app)
        .get("/iclock/getrequest")
        .query({ SN: serial, directory: "1" })
        .set("Authorization", "Bearer " + token)
        .set("X-Forwarded-Proto", "https");
    expect((await poll("0".repeat(64))).status).toBe(401);
    expect((await poll(credential)).text).toMatch(/^C:\d+:DATA QUERY USERINFO\n$/);
    expect((await poll(credential)).text).toBe("OK");
    const users = [
      { deviceUserId: "0007", name: "Synthetic worker" },
      { deviceUserId: "0012", name: "Synthetic employee" },
    ];
    expect((await push(JSON.stringify(users), "0".repeat(64), "USERDIRECTORY")).status).toBe(401);
    expect(
      (await push(JSON.stringify([{ ...users[0], password: "secret" }]), credential, "USERDIRECTORY")).status
    ).toBe(400);
    expect((await push(JSON.stringify(users), credential, "USERDIRECTORY")).text).toBe("OK: 2");
    const view = await scoped(() => loadAttendanceDevices(db, ctx.companyId, deviceId, "", 0));
    if (!("directoryUsers" in view)) throw new Error("The device view has no user directory");
    expect(view.directoryUsers.map(({ deviceUserId, name }) => ({ deviceUserId, name }))).toEqual(users);
  });

  it("requires reviewed shifts and rejects stale approval and stale payroll evidence", async () => {
    await scoped(() =>
      saveMachineSchedule(db, ctx.companyId, "factory", actor(), {
        action: "schedule",
        companyId: ctx.companyId,
        people: [{ kind: "worker", personId: worker.id }],
        from: date,
        to: date,
        locationId: ctx.locationId,
        timezone: "Asia/Beirut",
        shiftName: "Day",
        dayKind: "work",
        weekdays: [1],
        startMinute: 480,
        endMinute: 1020,
        graceMinutes: 10,
        breakMinutes: 60,
        halfDayMinutes: 240,
        replaceUnapproved: false,
      })
    );
    const report = () => scoped(() => loadMachineAttendanceReport(db, ctx.companyId, date, date));
    const row = (await report()).rows[0];
    expect(row.calculation).toMatchObject({
      status: "Present",
      regularMinutes: 480,
      overtimeMinutes: 60,
      complete: true,
    });
    const review = {
      action: "approve" as const,
      companyId: ctx.companyId,
      reviews: [{ scheduleId: row.id, fingerprint: row.fingerprint }],
      confirmNoMissingUploads: true as const,
      approveAbsences: false,
    };
    const approve = (value: typeof review) =>
      scoped(() => approveMachineAttendance(db, ctx.companyId, actor(), ctx.userId, value, [date]));
    await expect(
      approve({ ...review, reviews: [{ scheduleId: row.id, fingerprint: "0".repeat(64) }] })
    ).rejects.toThrow(/changed|ready/);
    expect(await approve(review)).toEqual({ approved: 1, alreadyApproved: 0 });
    expect(await approve(review)).toEqual({ approved: 0, alreadyApproved: 1 });
    const attendance = await scoped(
      async () =>
        await db
          .select()
          .from(factoryAttendance)
          .where(and(eq(factoryAttendance.companyId, ctx.companyId), eq(factoryAttendance.workerId, worker.id)))
    );
    expect(attendance).toHaveLength(1);
    expect(attendance[0].status).toBe("Present");
    const prepared = await scoped(() => loadApprovedMachinePayroll(db, ctx.companyId, [worker], date, date));
    const evidence = prepared.get(worker.id);
    expect(evidence?.hours).toMatchObject({ regularMinutes: 480, overtimeMinutes: 60, dailyUnits: 1, hourly: false });
    const verify = (fingerprint: string) =>
      scoped(() =>
        db.transaction(async (tx) => {
          await lockMachineAttendanceCompany(tx, ctx.companyId);
          return lockAndVerifyMachinePayroll(tx, ctx.companyId, [worker.id], date, date, { [worker.id]: fingerprint });
        })
      );
    expect(evidence).toBeDefined();
    await expect(verify(defined(evidence, "approved evidence").fingerprint)).resolves.toBeDefined();
    // Delayed upload after approval invalidates the evidence, never edits payroll.
    expect((await push("0007\t2025-12-01 17:30:00\t1\t15\t0")).status).toBe(200);
    expect((await report()).rows[0].changedAfterApproval).toBe(true);
    await expect(verify(defined(evidence, "approved evidence").fingerprint)).rejects.toThrow(
      /approve|reconcile|changed/
    );
    expect(
      await scoped(
        async () => await db.select().from(factoryPayrolls).where(eq(factoryPayrolls.companyId, ctx.companyId))
      )
    ).toHaveLength(0);
  });

  it("revokes old credentials immediately when rotated", async () => {
    const old = credential;
    const rotated = await action({ action: "rotate", companyId: ctx.companyId, deviceId });
    if (!("credential" in rotated)) throw new Error("Rotation failed");
    credential = defined(rotated.credential, "rotated credential");
    expect((await push(sample, old)).status).toBe(401);
    expect((await push(sample)).status).toBe(401);
    await action({ action: "enable", companyId: ctx.companyId, deviceId, enabled: true });
    expect((await push(sample)).status).toBe(200);
    expect((await push(sample, old)).status).toBe(401);
  });
});
