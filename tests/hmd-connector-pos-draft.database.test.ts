import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdPosDraftBindings } from "../server/services/hmdConnector/posDraftBindings";
import {
  accessPolicyVersions,
  accessRoleRules,
  accessRoleTemplates,
  auditLog,
  companies,
  draftPosSaleItems,
  draftPosSales,
  inventory,
  locations,
  roleFeaturePermissions,
  stockItems,
  userCompanyRoles,
  users,
  voucherEntries,
  vouchers,
} from "../shared/schema";
import { createPhase10Remaining, ERP_COMMIT } from "hmd-system-connector/remaining";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-draft-actor-${suffix}`;
const approverId = `hmd-draft-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let locationId = 0;
let otherLocationId = 0;
let stockItemId = 0;
let otherStockItemId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "draft-auth-1",
  enrollmentEpoch: "draft-enrollment-1",
  clientId: "hmd-draft-client",
  familyId: "hmd-draft-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "draft-approver-auth-1" });
const createInput = (reference: string, notes = "Synthetic draft") => ({
  locationId,
  items: [{ stockItemId, quantity: "2.000", rate: "7.50", amount: "15.00" }],
  notes,
  total: "15.00",
  clientReference: reference,
});

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD POS draft tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 12 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-draft-${suffix}`, name: `HMD draft synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-draft-other-${suffix}`, name: `HMD draft other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const createdLocations = await db
    .insert(locations)
    .values([
      { companyId, code: `DRAFT-${suffix}`, name: "Synthetic draft location" },
      { companyId: otherCompanyId, code: `DRAFT-OTHER-${suffix}`, name: "Other draft location" },
    ])
    .returning();
  locationId = createdLocations[0].id;
  otherLocationId = createdLocations[1].id;
  const createdItems = await db
    .insert(stockItems)
    .values([
      { companyId, code: `DRAFT-${suffix}`, name: "Synthetic draft stock", uom: "EA" },
      { companyId: otherCompanyId, code: `DRAFT-OTHER-${suffix}`, name: "Other draft stock", uom: "EA" },
    ])
    .returning();
  stockItemId = createdItems[0].id;
  otherStockItemId = createdItems[1].id;
  await db.insert(inventory).values([
    { companyId, locationId, stockItemId, quantity: "20.000", averageRate: "4.0000000", totalValue: "80.00" },
    {
      companyId: otherCompanyId,
      locationId: otherLocationId,
      stockItemId: otherStockItemId,
      quantity: "99.000",
      averageRate: "9.0000000",
      totalValue: "891.00",
    },
  ]);
  await db.insert(users).values([
    { id: actorId, username: actorId, password: "synthetic-not-a-login", active: true },
    { id: approverId, username: approverId, password: "synthetic-not-a-login", active: true },
  ]);
  await db.insert(userCompanyRoles).values([
    { userId: actorId, companyId, role: "Normal User", assignedLocationId: locationId },
    { userId: approverId, companyId, role: "Admin" },
  ]);
  await db.insert(roleFeaturePermissions).values([
    { companyId, role: "Normal User", featureKey: "mod_pos", enabled: true },
    { companyId, role: "Normal User", featureKey: "page_pos", enabled: true },
  ]);
});

afterAll(async () => {
  if (!isolated) return;
  await isolated.query("DROP TRIGGER IF EXISTS hmd_force_draft_audit_failure ON audit_log");
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_draft_audit_failure() CASCADE");
  await isolated.end();
});

function mount() {
  const crypto = createNodeSecurityCrypto();
  const layer = createPhase10Remaining({
    environment: "isolated",
    productionEnabled: false,
    erpCommit: ERP_COMMIT,
    bindings: createHmdPosDraftBindings({ erpCommit: ERP_COMMIT }),
    clock: { now: () => Date.now() },
    crypto,
  });
  const registry = buildMcpRegistry(layer.tools, "0.24.0");
  const store = createPostgresSecurityStore(isolated);
  const operationMap = new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation]));
  const service = createOperationService({
    clock: { now: () => Date.now() },
    crypto,
    registry: operationMap,
    policy: {
      allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
        current.employeeId === actorId && layer.checkApprovalIntent(current, intent),
      projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
        layer.checkProjection(intent, value, value as Json),
      allowApproval: async (context: unknown, approverUserId: string, _requester: typeof actor, intent: Intent) => {
        if (approverUserId !== approverId || intent.companyId !== companyId) return false;
        const result = await (context as Pick<import("pg").PoolClient, "query">).query(
          `SELECT u.active,r.role FROM users u JOIN user_company_roles r ON r.user_id=u.id
            WHERE u.id=$1 AND r.company_id=$2 LIMIT 1`,
          [approverUserId, companyId]
        );
        return result.rows[0]?.active === true && result.rows[0]?.role === "Admin";
      },
    },
    identityService: {
      assertEnabled: async () => undefined,
      verifyBrowser: async () => approver,
      active: async (_tx: unknown, employeeId: string) => (employeeId === approverId ? approver : actor),
    },
    oauth: {
      authenticate: async (_tx: unknown, token: string) => {
        if (token !== "hmd-draft-token") throw new Error("denied");
        return actor;
      },
      validateActor: async () => actor,
    },
    run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
    ttl: { approvalMs: 900_000 },
    allowSelfApproval: false,
  });
  const call = (name: string, args: Record<string, unknown>) =>
    registry.call(service, "hmd-draft-token", `hmd_remaining_${name}`, args);
  const write = (name: "draft_create" | "draft_update", input: Record<string, unknown>, key: string) =>
    call(name, { companyId, input, idempotencyKey: key });
  const read = (draftId: number, targetCompanyId = companyId, targetLocationId = locationId) =>
    call("pos_draft", { companyId: targetCompanyId, input: { draftId, locationId: targetLocationId } });
  const previewDelete = (input: Record<string, unknown>) => call("draft_delete_preview", { companyId, input });
  const prepareDelete = (view: { previewId: string; plan: unknown }, key: string) =>
    call("draft_delete_prepare", {
      companyId,
      input: { previewId: view.previewId, plan: view.plan },
      idempotencyKey: key,
    });
  const approve = async (pending: { approvalId: string }) => {
    const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );
  };
  const executeDelete = (view: { previewId: string; plan: unknown }, pending: { approvalId: string }, key: string) =>
    call("draft_delete_execute", {
      companyId,
      input: { previewId: view.previewId, plan: view.plan },
      idempotencyKey: key,
      approvalId: pending.approvalId,
    });
  return { read, write, previewDelete, prepareDelete, approve, executeDelete };
}

async function impactSnapshot() {
  const [stock] = await db
    .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, companyId),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, stockItemId)
      )
    );
  const companyVouchers = await db.select({ id: vouchers.id }).from(vouchers).where(eq(vouchers.companyId, companyId));
  const entries = await db
    .select({ id: voucherEntries.id })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
    .where(eq(vouchers.companyId, companyId));
  return { stock, voucherCount: companyVouchers.length, entryCount: entries.length };
}

describe("HMD public canonical POS draft lifecycle on PostgreSQL", () => {
  it("creates, reads, updates and separately approves deletion without posting a sale", async () => {
    const api = mount();
    const before = await impactSnapshot();
    const created = await api.write("draft_create", createInput(`create-${suffix}`), `draft-create-${suffix}`);
    expect(created).toMatchObject({ status: "committed", replayed: false });
    const draftId = Number(created.receiptId.split("-").at(-1));
    expect(Number.isSafeInteger(draftId)).toBe(true);
    expect(await api.write("draft_create", createInput(`create-${suffix}`), `draft-create-${suffix}`)).toMatchObject({
      status: "committed",
      replayed: true,
      receiptId: created.receiptId,
    });
    await expect(
      api.write("draft_create", createInput(`create-${suffix}`), `draft-create-duplicate-${suffix}`)
    ).rejects.toThrow();
    await expect(
      api.write(
        "draft_create",
        {
          ...createInput(`foreign-item-${suffix}`),
          items: [{ stockItemId: otherStockItemId, quantity: "2.000", rate: "7.50", amount: "15.00" }],
        },
        `draft-create-foreign-${suffix}`
      )
    ).rejects.toThrow();

    const first = (await api.read(draftId)).data as { revision: string; notes: string; total: string };
    expect(first).toMatchObject({
      companyId,
      draftId,
      ownerId: actorId,
      locationId,
      notes: "Synthetic draft",
      total: "15.00",
      status: "draft",
    });
    await expect(api.read(draftId, otherCompanyId, otherLocationId)).rejects.toThrow();
    await expect(api.read(draftId, companyId, otherLocationId)).rejects.toThrow();

    const update = {
      locationId,
      draftId,
      expectedRevision: first.revision,
      items: [{ stockItemId, quantity: "3.000", rate: "7.50", amount: "22.50" }],
      notes: "Updated synthetic draft",
      total: "22.50",
    };
    const [roleTemplate] = await db
      .insert(accessRoleTemplates)
      .values({ companyId, roleKey: "Normal User", displayName: "Normal User" })
      .returning();
    await db.insert(accessRoleRules).values({
      companyId,
      roleId: roleTemplate.id,
      resourceKey: "retail.pos",
      actionKey: "edit",
      decision: "deny",
      updatedBy: approverId,
    });
    await db.insert(accessPolicyVersions).values({
      companyId,
      revision: 1,
      mode: "active",
      updatedBy: approverId,
    });
    const previousV2 = process.env.PERMISSIONS_V2_ENFORCEMENT;
    try {
      process.env.PERMISSIONS_V2_ENFORCEMENT = "enabled";
      await expect(api.write("draft_update", update, `draft-update-v2-denied-${suffix}`)).rejects.toThrow();
    } finally {
      if (previousV2 === undefined) delete process.env.PERMISSIONS_V2_ENFORCEMENT;
      else process.env.PERMISSIONS_V2_ENFORCEMENT = previousV2;
    }
    const [left, right] = await Promise.allSettled([
      api.write("draft_update", update, `draft-update-a-${suffix}`),
      api.write("draft_update", { ...update, notes: "Concurrent losing update" }, `draft-update-b-${suffix}`),
    ]);
    expect([left.status, right.status].sort()).toEqual(["fulfilled", "rejected"]);
    const updated = (await api.read(draftId)).data as { revision: string; notes: string; total: string };
    expect(["Updated synthetic draft", "Concurrent losing update"]).toContain(updated.notes);
    expect(updated.total).toBe("22.50");

    const deleteInput = {
      draftId,
      locationId,
      expectedRevision: updated.revision,
      reason: "Synthetic approved cleanup",
    };
    const preview = (await api.previewDelete(deleteInput)).data as {
      previewId: string;
      plan: { request: { reason: string } };
    };
    const pending = await api.prepareDelete(preview, `draft-delete-${suffix}`);
    await api.approve(pending);
    const altered = structuredClone(preview);
    altered.plan.request.reason = "Altered after approval";
    await expect(api.executeDelete(altered, pending, `draft-delete-${suffix}`)).rejects.toThrow();

    await db
      .update(roleFeaturePermissions)
      .set({ enabled: false })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "mod_pos")
        )
      );
    await expect(api.executeDelete(preview, pending, `draft-delete-${suffix}`)).rejects.toThrow();
    await db
      .update(roleFeaturePermissions)
      .set({ enabled: true })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "mod_pos")
        )
      );
    await db
      .update(userCompanyRoles)
      .set({ role: "Manager" })
      .where(and(eq(userCompanyRoles.userId, approverId), eq(userCompanyRoles.companyId, companyId)));
    await expect(api.executeDelete(preview, pending, `draft-delete-${suffix}`)).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.userId, approverId), eq(userCompanyRoles.companyId, companyId)));
    expect(await api.executeDelete(preview, pending, `draft-delete-${suffix}`)).toMatchObject({
      status: "committed",
      replayed: false,
    });
    expect(await api.executeDelete(preview, pending, `draft-delete-${suffix}`)).toMatchObject({
      status: "committed",
      replayed: true,
    });
    await expect(api.read(draftId)).rejects.toThrow();

    const after = await impactSnapshot();
    expect(after).toEqual(before);
    const events = await db
      .select({ action: auditLog.action, recordIdentifier: auditLog.recordIdentifier })
      .from(auditLog)
      .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, "hmd_pos_draft")));
    expect(events.map((event) => event.action).sort()).toEqual(["create", "delete", "update"]);
    expect(events.filter((event) => event.recordIdentifier === `draft:${companyId}:create-${suffix}`)).toHaveLength(1);
  });

  it("rolls the draft and security receipt back when the canonical audit write fails", async () => {
    const api = mount();
    await isolated.query(`
      CREATE OR REPLACE FUNCTION hmd_force_draft_audit_failure() RETURNS trigger AS $$
      BEGIN
        IF NEW.table_name = 'hmd_pos_draft' THEN RAISE EXCEPTION 'synthetic HMD draft audit failure'; END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER hmd_force_draft_audit_failure BEFORE INSERT ON audit_log
      FOR EACH ROW EXECUTE FUNCTION hmd_force_draft_audit_failure();
    `);
    const reference = `rollback-${suffix}`;
    const key = `draft-rollback-${suffix}`;
    await expect(api.write("draft_create", createInput(reference), key)).rejects.toThrow();
    expect(
      await db
        .select({ id: draftPosSales.id })
        .from(draftPosSales)
        .innerJoin(draftPosSaleItems, eq(draftPosSaleItems.draftId, draftPosSales.id))
        .where(and(eq(draftPosSales.userId, actorId), eq(draftPosSales.notes, "Synthetic draft")))
    ).toHaveLength(0);
    await isolated.query("DROP TRIGGER hmd_force_draft_audit_failure ON audit_log");
    await isolated.query("DROP FUNCTION hmd_force_draft_audit_failure()");
    expect(await api.write("draft_create", createInput(reference), key)).toMatchObject({
      status: "committed",
      replayed: false,
    });
  });
});
