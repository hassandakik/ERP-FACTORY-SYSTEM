import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { factoryAttendanceToday } from "../server/routes/factory/attendanceEditPolicy";
import { createHmdFactoryMutationBindings } from "../server/services/hmdConnector/factoryMutationBindings";
import { auditLog, companies, factoryAttendance, factoryWorkers, userCompanyRoles, users } from "../shared/schema";
import { createPhase9Factory, ERP_COMMIT } from "../../hmd-system-connector/src/factory/index.mjs";
import { buildMcpRegistry } from "../../hmd-system-connector/src/mcp/registry.mjs";
import { createNodeSecurityCrypto } from "../../hmd-system-connector/src/security/node-crypto.mjs";
import type { Intent } from "../../hmd-system-connector/src/security/index.mjs";
import { createOperationService } from "../../hmd-system-connector/src/security/operations.mjs";
import { createPostgresSecurityStore } from "../../hmd-system-connector/src/security/postgres-store.mjs";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-attendance-actor-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let workerId = 0;
let otherWorkerId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "attendance-auth-1",
  enrollmentEpoch: "attendance-enrollment-1",
  clientId: "hmd-attendance-client",
  familyId: "hmd-attendance-family",
  resource: "https://hmd-test.invalid/mcp",
});

async function attendanceRow() {
  const [row] = await db
    .select()
    .from(factoryAttendance)
    .where(
      and(
        eq(factoryAttendance.companyId, companyId),
        eq(factoryAttendance.workerId, workerId),
        eq(factoryAttendance.attendanceDate, factoryAttendanceToday())
      )
    );
  return row;
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD attendance tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-att-${suffix}`, name: `HMD attendance synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-att-other-${suffix}`, name: `HMD attendance other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const createdWorkers = await db
    .insert(factoryWorkers)
    .values([
      { companyId, employeeCode: `ATT-${suffix}`, fullName: "Synthetic Attendance Worker", active: true },
      { companyId: otherCompanyId, employeeCode: `OTHER-${suffix}`, fullName: "Other Company Worker", active: true },
    ])
    .returning();
  workerId = createdWorkers[0].id;
  otherWorkerId = createdWorkers[1].id;
  await db.insert(users).values({
    id: actorId,
    username: actorId,
    password: "synthetic-not-a-login",
    active: true,
  });
  await db.insert(userCompanyRoles).values({ userId: actorId, companyId, role: "Admin" });
});

afterAll(async () => {
  if (!isolated) return;
  await isolated.query("DROP TRIGGER IF EXISTS hmd_force_security_audit_failure ON hmd_connector_security_audit");
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_security_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD public attendance connector binding on PostgreSQL", () => {
  it("uses canonical same-day attendance with scope, revocation, idempotency and atomic rollback", async () => {
    const bindings = createHmdFactoryMutationBindings({ erpCommit: ERP_COMMIT });
    const layer = createPhase9Factory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings,
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.15.0");
    const store = createPostgresSecurityStore(isolated);
    const operationMap = new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation]));
    const service = createOperationService({
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
      registry: operationMap,
      policy: {
        allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
          current.employeeId === actorId && layer.checkApprovalIntent(current, intent),
        projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
          layer.checkProjection(intent, value, value),
        allowApproval: async () => false,
      },
      identityService: {
        assertEnabled: async () => undefined,
        verifyBrowser: async () => actor,
        active: async () => actor,
      },
      oauth: {
        authenticate: async (_tx: unknown, token: string) => {
          if (token !== "hmd-attendance-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const date = factoryAttendanceToday();
    const read = async (targetCompanyId = companyId, targetWorkerId = workerId) =>
      (
        await registry.call(service, "hmd-attendance-token", "hmd_factory_attendance_read", {
          companyId: targetCompanyId,
          input: { workerId: targetWorkerId, date },
        })
      ).data;
    const execute = (input: Record<string, unknown>, idempotencyKey: string) =>
      registry.call(service, "hmd-attendance-token", "hmd_factory_attendance_set", {
        companyId,
        input,
        idempotencyKey,
      });

    expect(await attendanceRow()).toBeUndefined();
    const before = await read();
    expect(before).toMatchObject({ companyId, workerId, date, status: "Absent", active: true });
    expect(before.revision).toMatch(/^[a-f0-9]{64}$/);
    await expect(read(otherCompanyId, otherWorkerId)).rejects.toThrow();

    const presentInput = {
      workerId,
      date,
      status: "Present",
      expectedRevision: before.revision,
      notes: "Synthetic public connector qualification",
    };
    const committed = await execute(presentInput, "attendance-present-1");
    expect(committed.replayed).toBe(false);
    expect(await attendanceRow()).toMatchObject({
      companyId,
      workerId,
      attendanceDate: date,
      status: "Present",
      notes: "Synthetic public connector qualification",
    });
    const attendanceAudits = () =>
      db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, "factory_attendance")));
    expect(await attendanceAudits()).toHaveLength(1);

    const replay = await execute(presentInput, "attendance-present-1");
    expect(replay.replayed).toBe(true);
    expect(await attendanceAudits()).toHaveLength(1);
    await expect(execute({ ...presentInput, notes: "altered replay" }, "attendance-present-1")).rejects.toThrow();

    const afterPresent = await read();
    expect(afterPresent).toMatchObject({ status: "Present", active: true });
    expect(afterPresent.revision).not.toBe(before.revision);
    await expect(execute(presentInput, "attendance-stale-revision-1")).rejects.toThrow();

    const lateInput = {
      workerId,
      date,
      status: "Late",
      expectedRevision: afterPresent.revision,
      notes: "Synthetic rollback qualification",
    };
    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(execute(lateInput, "attendance-late-1")).rejects.toThrow();
    expect((await attendanceRow())?.status).toBe("Present");
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));

    await isolated.query(`CREATE FUNCTION hmd_force_security_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD attendance security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_security_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_security_audit_failure()`);
    await expect(execute(lateInput, "attendance-late-1")).rejects.toThrow(
      "forced HMD attendance security audit failure"
    );
    expect(await attendanceRow()).toMatchObject({
      status: "Present",
      notes: "Synthetic public connector qualification",
    });
    expect(await attendanceAudits()).toHaveLength(1);
    await isolated.query("DROP TRIGGER hmd_force_security_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_security_audit_failure()");

    const retried = await execute(lateInput, "attendance-late-1");
    expect(retried.replayed).toBe(false);
    expect(await attendanceRow()).toMatchObject({ status: "Late", notes: "Synthetic rollback qualification" });
    expect(await attendanceAudits()).toHaveLength(2);
    const finalReplay = await execute(lateInput, "attendance-late-1");
    expect(finalReplay.replayed).toBe(true);
    expect(await attendanceAudits()).toHaveLength(2);
  });
});
