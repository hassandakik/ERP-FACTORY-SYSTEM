import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdInventoryMutationBindings } from "../server/services/hmdConnector/inventoryMutationBindings";
import {
  auditLog,
  canonicalStockMovementAudit,
  canonicalStockMovementRequests,
  canonicalStockMovements,
  companies,
  inventory,
  locations,
  stockItems,
  stockTransferItems,
  stockTransferVouchers,
  userCompanyRoles,
  users,
  vouchers,
} from "../shared/schema";
import { createPhase7Inventory, ERP_COMMIT } from "../../hmd-system-connector/src/inventory/index.mjs";
import { buildMcpRegistry } from "../../hmd-system-connector/src/mcp/registry.mjs";
import { createNodeSecurityCrypto } from "../../hmd-system-connector/src/security/node-crypto.mjs";
import type { Intent } from "../../hmd-system-connector/src/security/index.mjs";
import { createOperationService } from "../../hmd-system-connector/src/security/operations.mjs";
import { createPostgresSecurityStore } from "../../hmd-system-connector/src/security/postgres-store.mjs";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-actor-${suffix}`;
const approverId = `hmd-approver-${suffix}`;
let companyId = 0;
let sourceId = 0;
let destinationId = 0;
let itemId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "actor-auth-1",
  enrollmentEpoch: "actor-enrollment-1",
  clientId: "hmd-database-client",
  familyId: "hmd-database-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "approver-auth-1" });

async function stock() {
  const rows = await db
    .select({ locationId: inventory.locationId, quantity: inventory.quantity, totalValue: inventory.totalValue })
    .from(inventory)
    .where(and(eq(inventory.companyId, companyId), eq(inventory.stockItemId, itemId)));
  return Object.fromEntries(
    rows.map((row) => [row.locationId, { quantity: row.quantity, totalValue: row.totalValue }])
  );
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD stock transfer tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const [company] = await db
    .insert(companies)
    .values({ code: `hmd-${suffix}`, name: `HMD synthetic ${suffix}`, baseCurrency: "USD" })
    .returning();
  companyId = company.id;
  const createdLocations = await db
    .insert(locations)
    .values([
      { companyId, code: `hmd-src-${suffix}`, name: "HMD synthetic source" },
      { companyId, code: `hmd-dst-${suffix}`, name: "HMD synthetic destination" },
    ])
    .returning();
  sourceId = createdLocations[0].id;
  destinationId = createdLocations[1].id;
  const [item] = await db
    .insert(stockItems)
    .values({ companyId, code: `HMD-${suffix}`, name: "HMD synthetic stock", uom: "EA", active: true })
    .returning();
  itemId = item.id;
  await db.insert(inventory).values([
    {
      companyId,
      locationId: sourceId,
      stockItemId: itemId,
      quantity: "10.000",
      averageRate: "5.0000000",
      totalValue: "50.00",
    },
    {
      companyId,
      locationId: destinationId,
      stockItemId: itemId,
      quantity: "2.000",
      averageRate: "4.0000000",
      totalValue: "8.00",
    },
  ]);
  await db.insert(users).values([
    { id: actorId, username: actorId, password: "synthetic-not-a-login", active: true },
    { id: approverId, username: approverId, password: "synthetic-not-a-login", active: true },
  ]);
  await db.insert(userCompanyRoles).values([
    { userId: actorId, companyId, role: "Admin" },
    { userId: approverId, companyId, role: "Admin" },
  ]);
});

afterAll(async () => {
  if (!isolated) return;
  await isolated.query("DROP TRIGGER IF EXISTS hmd_force_security_audit_failure ON hmd_connector_security_audit");
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_security_audit_failure() CASCADE");
  const transferRows = await db
    .select({ transferId: stockTransferVouchers.id, voucherId: stockTransferVouchers.voucherId })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(eq(vouchers.companyId, companyId));
  if (transferRows.length) {
    await db.delete(stockTransferItems).where(
      inArray(
        stockTransferItems.transferId,
        transferRows.map((row) => row.transferId)
      )
    );
    await db.delete(stockTransferVouchers).where(
      inArray(
        stockTransferVouchers.id,
        transferRows.map((row) => row.transferId)
      )
    );
    await db.delete(vouchers).where(
      inArray(
        vouchers.id,
        transferRows.map((row) => row.voucherId)
      )
    );
  }
  await db.delete(canonicalStockMovements).where(eq(canonicalStockMovements.companyId, companyId));
  await db.delete(canonicalStockMovementAudit).where(eq(canonicalStockMovementAudit.companyId, companyId));
  await db.delete(canonicalStockMovementRequests).where(eq(canonicalStockMovementRequests.companyId, companyId));
  // audit_log is intentionally append-only, including in qualification. The
  // synthetic company identifier remains as durable evidence until this whole
  // disposable database is destroyed.
  await db.delete(inventory).where(eq(inventory.companyId, companyId));
  await db.delete(vouchers).where(eq(vouchers.companyId, companyId));
  await db.delete(stockItems).where(eq(stockItems.companyId, companyId));
  await db.delete(userCompanyRoles).where(eq(userCompanyRoles.companyId, companyId));
  await db.delete(users).where(inArray(users.id, [actorId, approverId]));
  await db.delete(locations).where(eq(locations.companyId, companyId));
  await db.delete(companies).where(eq(companies.id, companyId));
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  await isolated.end();
});

describe("HMD public stock-transfer connector binding on PostgreSQL", () => {
  it("binds exact approval to the canonical service, rolls back failures and executes once", async () => {
    const bindings = createHmdInventoryMutationBindings({ erpCommit: ERP_COMMIT });
    const layer = createPhase7Inventory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings,
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.14.0");
    const store = createPostgresSecurityStore(isolated);
    const operationMap = new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation]));
    const service = createOperationService({
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
      registry: operationMap,
      policy: {
        allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
          current.employeeId === actorId &&
          intent.companyId === companyId &&
          layer.checkApprovalIntent(current, intent),
        projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
          layer.checkProjection(intent, value, value),
        allowApproval: async (_context: unknown, approverUserId: string) => approverUserId === approverId,
      },
      identityService: {
        assertEnabled: async () => undefined,
        verifyBrowser: async () => approver,
        active: async (_tx: unknown, employeeId: string) => (employeeId === approverId ? approver : actor),
      },
      oauth: {
        authenticate: async (_tx: unknown, token: string) => {
          if (token !== "hmd-test-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const request = {
      sourceLocationId: sourceId,
      destinationLocationId: destinationId,
      businessDate: "2026-08-14",
      items: [{ stockItemId: itemId, quantity: "3.000" }],
      reason: "Synthetic approved connector qualification",
    };
    const before = await stock();
    const preview = (
      await registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_preview", {
        companyId,
        input: request,
      })
    ).data;
    const exactInput = { previewId: preview.previewId, plan: preview.plan };

    await expect(
      registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-transfer-exact-1",
        approvalId: "x".repeat(43),
      })
    ).rejects.toThrow();
    expect(await stock()).toEqual(before);

    const pending = await registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_prepare", {
      companyId,
      input: exactInput,
      idempotencyKey: "hmd-transfer-exact-1",
    });
    const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );

    const altered = structuredClone(exactInput);
    altered.plan.request.items[0].quantity = "4.000";
    await expect(
      registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_execute", {
        companyId,
        input: altered,
        idempotencyKey: "hmd-transfer-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    expect(await stock()).toEqual(before);

    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(
      registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-transfer-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    expect(await stock()).toEqual(before);

    await isolated.query(`CREATE FUNCTION hmd_force_security_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_security_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_security_audit_failure()`);
    await expect(
      registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-transfer-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow("forced HMD security audit failure");
    expect(await stock()).toEqual(before);
    expect(
      await db
        .select()
        .from(stockTransferVouchers)
        .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
        .where(eq(vouchers.companyId, companyId))
    ).toHaveLength(0);
    await isolated.query("DROP TRIGGER hmd_force_security_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_security_audit_failure()");

    const execute = () =>
      registry.call(service, "hmd-test-token", "hmd_inventory_stock_transfer_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-transfer-exact-1",
        approvalId: pending.approvalId,
      });
    const committed = await execute();
    const replay = await execute();
    expect(committed.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(await stock()).toEqual({
      [sourceId]: { quantity: "7.000", totalValue: "35.00" },
      [destinationId]: { quantity: "5.000", totalValue: "23.00" },
    });
    expect(
      await db
        .select()
        .from(stockTransferVouchers)
        .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
        .where(eq(vouchers.companyId, companyId))
    ).toHaveLength(1);
    const audits = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, "stock_transfer_vouchers")));
    expect(audits).toHaveLength(1);
    expect(audits[0].recordIdentifier).toBe("hmd-transfer-exact-1");
    expect(
      await isolated.query("SELECT event_payload->>'type' AS type FROM hmd_connector_security_audit ORDER BY audit_id")
    ).toMatchObject({ rowCount: expect.any(Number) });

    const [createdDocument] = await db
      .select({ voucherId: vouchers.id })
      .from(vouchers)
      .where(eq(vouchers.companyId, companyId));
    const reverseRequest = {
      voucherId: createdDocument.voucherId,
      businessDate: new Date().toISOString().slice(0, 10),
      reason: "Synthetic exact transfer reversal",
    };
    const reversePreview = (
      await registry.call(service, "hmd-test-token", "hmd_inventory_transfer_reverse_preview", {
        companyId,
        input: reverseRequest,
      })
    ).data;
    const reverseInput = { previewId: reversePreview.previewId, plan: reversePreview.plan };
    const reversePending = await registry.call(service, "hmd-test-token", "hmd_inventory_transfer_reverse_prepare", {
      companyId,
      input: reverseInput,
      idempotencyKey: "hmd-transfer-reverse-1",
    });
    const reverseReview = await service.reviewApproval(reversePending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: reversePending.approvalId, fingerprint: reverseReview.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );
    const reversed = await registry.call(service, "hmd-test-token", "hmd_inventory_transfer_reverse_execute", {
      companyId,
      input: reverseInput,
      idempotencyKey: "hmd-transfer-reverse-1",
      approvalId: reversePending.approvalId,
    });
    expect(reversed.replayed).toBe(false);
    expect(
      (
        await registry.call(service, "hmd-test-token", "hmd_inventory_transfer_reverse_execute", {
          companyId,
          input: reverseInput,
          idempotencyKey: "hmd-transfer-reverse-1",
          approvalId: reversePending.approvalId,
        })
      ).replayed
    ).toBe(true);
    expect(await stock()).toEqual(before);
    const [retired] = await db
      .select({ deletedAt: vouchers.deletedAt })
      .from(vouchers)
      .where(eq(vouchers.id, createdDocument.voucherId));
    expect(retired.deletedAt).not.toBeNull();
    expect(
      await db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, "stock_transfer_vouchers")))
    ).toHaveLength(2);
  });
});
