import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdInventoryMutationBindings } from "../server/services/hmdConnector/inventoryMutationBindings";
import { auditLog, companies, containers, suppliers, userCompanyRoles, users } from "../shared/schema";
import { createPhase7Inventory, ERP_COMMIT } from "../../hmd-system-connector/src/inventory/index.mjs";
import { buildMcpRegistry } from "../../hmd-system-connector/src/mcp/registry.mjs";
import { createNodeSecurityCrypto } from "../../hmd-system-connector/src/security/node-crypto.mjs";
import type { Intent } from "../../hmd-system-connector/src/security/index.mjs";
import { createOperationService } from "../../hmd-system-connector/src/security/operations.mjs";
import { createPostgresSecurityStore } from "../../hmd-system-connector/src/security/postgres-store.mjs";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-tracking-actor-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let containerId = 0;
let otherContainerId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "tracking-auth-1",
  enrollmentEpoch: "tracking-enrollment-1",
  clientId: "hmd-tracking-client",
  familyId: "hmd-tracking-family",
  resource: "https://hmd-test.invalid/mcp",
});

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD tracking tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-track-${suffix}`, name: `HMD tracking synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-track-other-${suffix}`, name: `HMD tracking other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const createdSuppliers = await db
    .insert(suppliers)
    .values([
      {
        companyId,
        code: `TRACK-${suffix}`,
        legalName: "Synthetic tracking supplier",
        email: "tracking@example.invalid",
      },
      {
        companyId: otherCompanyId,
        code: `OTHER-${suffix}`,
        legalName: "Other tracking supplier",
        email: "other@example.invalid",
      },
    ])
    .returning();
  const createdContainers = await db
    .insert(containers)
    .values([
      {
        companyId,
        containerNumber: `HMD-TRACK-${suffix}`,
        supplierId: createdSuppliers[0].id,
        importDate: "2026-01-01",
        status: "OTW",
        transportFee: "125.00",
        dutyFee: "75.00",
      },
      {
        companyId: otherCompanyId,
        containerNumber: `HMD-TRACK-OTHER-${suffix}`,
        supplierId: createdSuppliers[1].id,
        importDate: "2026-01-01",
        status: "OTW",
      },
    ])
    .returning();
  containerId = createdContainers[0].id;
  otherContainerId = createdContainers[1].id;
  await db.insert(users).values({ id: actorId, username: actorId, password: "synthetic-not-a-login", active: true });
  await db.insert(userCompanyRoles).values({ userId: actorId, companyId, role: "Admin" });
});

afterAll(async () => {
  if (!isolated) return;
  await isolated.query(
    "DROP TRIGGER IF EXISTS hmd_force_tracking_security_audit_failure ON hmd_connector_security_audit"
  );
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_tracking_security_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD public container-tracking binding on PostgreSQL", () => {
  it("updates only locked metadata with scope, revocation, idempotency and rollback", async () => {
    const layer = createPhase7Inventory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: createHmdInventoryMutationBindings({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.16.0");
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
          if (token !== "hmd-tracking-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const read = async (targetCompanyId = companyId, targetContainerId = containerId) =>
      (
        await registry.call(service, "hmd-tracking-token", "hmd_inventory_tracking_read", {
          companyId: targetCompanyId,
          input: { containerId: targetContainerId },
        })
      ).data;
    const execute = (input: Record<string, unknown>, idempotencyKey: string) =>
      registry.call(service, "hmd-tracking-token", "hmd_inventory_tracking_update", {
        companyId,
        input,
        idempotencyKey,
      });
    const audits = () =>
      db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, "containers")));

    const before = await read();
    expect(before).toMatchObject({ companyId, containerId, status: "OTW" });
    expect(before.revision).toMatch(/^[a-f0-9]{64}$/);
    await expect(read(otherCompanyId, otherContainerId)).rejects.toThrow();
    const firstInput = {
      containerId,
      expectedRevision: before.revision,
      patch: {
        eta: "2026-05-10",
        transporter: "Synthetic Carrier",
        numberPlate: "SYN-101",
        trackingLocation: "Synthetic Border",
        borderDate: "2026-05-01",
        docsSentDate: "2026-04-25",
      },
    };
    expect((await execute(firstInput, "tracking-update-1")).replayed).toBe(false);
    const [persisted] = await db.select().from(containers).where(eq(containers.id, containerId));
    expect(persisted).toMatchObject({
      status: "OTW",
      eta: "2026-05-10",
      transporter: "Synthetic Carrier",
      numberPlate: "SYN-101",
      trackingLocation: "Synthetic Border",
      borderDate: "2026-05-01",
      docsSentDate: "2026-04-25",
      transportFee: "125.00",
      dutyFee: "75.00",
      offloadDate: null,
    });
    expect(await audits()).toHaveLength(1);
    expect((await execute(firstInput, "tracking-update-1")).replayed).toBe(true);
    expect(await audits()).toHaveLength(1);
    await expect(
      execute({ ...firstInput, patch: { ...firstInput.patch, numberPlate: "ALTERED" } }, "tracking-update-1")
    ).rejects.toThrow();

    const afterFirst = await read();
    await expect(execute(firstInput, "tracking-stale-1")).rejects.toThrow();
    const secondInput = {
      containerId,
      expectedRevision: afterFirst.revision,
      patch: { trackingLocation: "Synthetic Port" },
    };
    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(execute(secondInput, "tracking-update-2")).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));

    await isolated.query(`CREATE FUNCTION hmd_force_tracking_security_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD tracking security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_tracking_security_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_tracking_security_audit_failure()`);
    await expect(execute(secondInput, "tracking-update-2")).rejects.toThrow(
      "forced HMD tracking security audit failure"
    );
    expect((await db.select().from(containers).where(eq(containers.id, containerId)))[0].trackingLocation).toBe(
      "Synthetic Border"
    );
    expect(await audits()).toHaveLength(1);
    await isolated.query("DROP TRIGGER hmd_force_tracking_security_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_tracking_security_audit_failure()");

    expect((await execute(secondInput, "tracking-update-2")).replayed).toBe(false);
    expect((await db.select().from(containers).where(eq(containers.id, containerId)))[0]).toMatchObject({
      status: "OTW",
      trackingLocation: "Synthetic Port",
      transportFee: "125.00",
      dutyFee: "75.00",
      offloadDate: null,
    });
    expect(await audits()).toHaveLength(2);
    expect((await execute(secondInput, "tracking-update-2")).replayed).toBe(true);
    expect(await audits()).toHaveLength(2);
  });
});
