import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdInventoryMutationBindings } from "../server/services/hmdConnector/inventoryMutationBindings";
import {
  auditLog,
  canonicalStockMovements,
  companies,
  glInventoryCutovers,
  inventory,
  ledgerAccounts,
  locations,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  stockItems,
  userCompanyRoles,
  users,
  voucherEntries,
  vouchers,
} from "../shared/schema";
import { createPhase7Inventory, ERP_COMMIT } from "../../hmd-system-connector/src/inventory/index.mjs";
import { buildMcpRegistry } from "../../hmd-system-connector/src/mcp/registry.mjs";
import { createNodeSecurityCrypto } from "../../hmd-system-connector/src/security/node-crypto.mjs";
import type { Intent } from "../../hmd-system-connector/src/security/index.mjs";
import { createOperationService } from "../../hmd-system-connector/src/security/operations.mjs";
import { createPostgresSecurityStore } from "../../hmd-system-connector/src/security/postgres-store.mjs";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-reverse-actor-${suffix}`;
const approverId = `hmd-reverse-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let locationId = 0;
let itemId = 0;
let voucherId = 0;
let adjustmentId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "reverse-auth-1",
  enrollmentEpoch: "reverse-enrollment-1",
  clientId: "hmd-reverse-client",
  familyId: "hmd-reverse-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "reverse-approver-auth-1" });

async function balance() {
  const [row] = await db
    .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
    .from(inventory)
    .where(
      and(eq(inventory.companyId, companyId), eq(inventory.locationId, locationId), eq(inventory.stockItemId, itemId))
    );
  return row;
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD stock-adjustment reversal tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-reverse-${suffix}`, name: `HMD reversal synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-reverse-other-${suffix}`, name: `HMD reversal other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const [location] = await db
    .insert(locations)
    .values({ companyId, code: `hmd-reverse-${suffix}`, name: "HMD synthetic reversal location" })
    .returning();
  locationId = location.id;
  const [item] = await db
    .insert(stockItems)
    .values({ companyId, code: `HMD-REV-${suffix}`, name: "HMD synthetic reversal stock", uom: "EA", active: true })
    .returning();
  itemId = item.id;
  await db.insert(inventory).values({
    companyId,
    locationId,
    stockItemId: itemId,
    quantity: "12.000",
    averageRate: "5.0000000",
    totalValue: "60.00",
  });
  const accounts = await db
    .insert(ledgerAccounts)
    .values([
      { companyId, code: "INVENTORY", name: "Inventory", accountType: "Asset", openingBalanceSide: "Dr" },
      {
        companyId,
        code: "INVENTORY_ADJUSTMENT",
        name: "Inventory Adjustment",
        accountType: "Expense",
        openingBalanceSide: "Dr",
      },
    ])
    .returning();
  const inventoryAccountId = accounts.find((account) => account.code === "INVENTORY")!.id;
  const adjustmentAccountId = accounts.find((account) => account.code === "INVENTORY_ADJUSTMENT")!.id;
  await db.insert(glInventoryCutovers).values({
    companyId,
    effectiveFrom: "2000-01-01",
    status: "ACTIVE",
    openingPlan: { qualification: true },
    appliedBy: actorId,
  });
  const [voucher] = await db
    .insert(vouchers)
    .values({
      companyId,
      locationId,
      voucherNumber: `HMD-REV-${suffix}`,
      voucherType: "Production",
      voucherDate: new Date().toISOString().slice(0, 10),
      description: "Synthetic exact production adjustment",
      totalAmount: "10.00",
      currency: "USD",
      optional: false,
    })
    .returning();
  voucherId = voucher.id;
  await db.insert(voucherEntries).values([
    { voucherId, ledgerAccountId: inventoryAccountId, debitAmount: "10.00", creditAmount: "0.00" },
    { voucherId, ledgerAccountId: adjustmentAccountId, debitAmount: "0.00", creditAmount: "10.00" },
  ]);
  const [adjustment] = await db
    .insert(stockAdjustmentVouchers)
    .values({ voucherId, locationId, adjustmentType: "Production", notes: "Synthetic exact source" })
    .returning();
  adjustmentId = adjustment.id;
  await db.insert(stockAdjustmentItems).values({
    adjustmentId: adjustment.id,
    stockItemId: itemId,
    quantity: "2.000",
    rate: "5.00",
    totalAmount: "10.00",
    valueMoved: "10.00",
  });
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
  await isolated.query(
    "DROP TRIGGER IF EXISTS hmd_force_reverse_security_audit_failure ON hmd_connector_security_audit"
  );
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_reverse_security_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD public exact stock-adjustment reversal on PostgreSQL", () => {
  it("retires the exact voucher once and rolls stock, ledger visibility and audit back atomically", async () => {
    const layer = createPhase7Inventory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: createHmdInventoryMutationBindings({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.18.0");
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
          if (token !== "hmd-reverse-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const request = {
      voucherId,
      businessDate: new Date().toISOString().slice(0, 10),
      reason: "Synthetic exact adjustment reversal",
    };
    await expect(
      registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_preview", {
        companyId: otherCompanyId,
        input: request,
      })
    ).rejects.toThrow();
    const preview = (
      await registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_preview", {
        companyId,
        input: request,
      })
    ).data;
    expect(preview.plan.effect.stock).toEqual([
      {
        stockItemId: itemId,
        locationId,
        beforeQuantity: "12.000",
        afterQuantity: "10.000",
        beforeValue: "60.00",
        afterValue: "50.00",
      },
    ]);
    expect(preview.plan.effect.originalStock).toEqual([
      { stockItemId: itemId, locationId, quantityDelta: "2.000", valueDelta: "10.00" },
    ]);
    expect(preview.plan.effect.retirements).toEqual([
      expect.objectContaining({ voucherId, revision: expect.stringMatching(/^hmd-/) }),
    ]);
    const exactInput = { previewId: preview.previewId, plan: preview.plan };
    const pending = await registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_prepare", {
      companyId,
      input: exactInput,
      idempotencyKey: "hmd-adjustment-reverse-1",
    });
    const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );
    const altered = structuredClone(exactInput);
    altered.plan.request.reason = "Altered reversal";
    await expect(
      registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_execute", {
        companyId,
        input: altered,
        idempotencyKey: "hmd-adjustment-reverse-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    expect(await balance()).toEqual({ quantity: "12.000", totalValue: "60.00" });

    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(
      registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjustment-reverse-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));

    await isolated.query(`CREATE FUNCTION hmd_force_reverse_security_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD reversal security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_reverse_security_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_reverse_security_audit_failure()`);
    await expect(
      registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjustment-reverse-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow("forced HMD reversal security audit failure");
    expect(await balance()).toEqual({ quantity: "12.000", totalValue: "60.00" });
    expect((await db.select().from(vouchers).where(eq(vouchers.id, voucherId)))[0].deletedAt).toBeNull();
    expect(
      await db.select().from(stockAdjustmentItems).where(eq(stockAdjustmentItems.adjustmentId, adjustmentId))
    ).toHaveLength(1);
    expect(
      await db.select().from(canonicalStockMovements).where(eq(canonicalStockMovements.companyId, companyId))
    ).toHaveLength(0);
    await isolated.query("DROP TRIGGER hmd_force_reverse_security_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_reverse_security_audit_failure()");

    const execute = () =>
      registry.call(service, "hmd-reverse-token", "hmd_inventory_adjustment_reverse_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjustment-reverse-1",
        approvalId: pending.approvalId,
      });
    expect((await execute()).replayed).toBe(false);
    expect((await execute()).replayed).toBe(true);
    expect(await balance()).toEqual({ quantity: "10.000", totalValue: "50.00" });
    expect((await db.select().from(vouchers).where(eq(vouchers.id, voucherId)))[0].deletedAt).not.toBeNull();
    expect(
      await db.select().from(stockAdjustmentItems).where(eq(stockAdjustmentItems.adjustmentId, adjustmentId))
    ).toHaveLength(0);
    expect(
      await db.select().from(stockAdjustmentVouchers).where(eq(stockAdjustmentVouchers.id, adjustmentId))
    ).toHaveLength(0);
    expect(
      await db.select().from(canonicalStockMovements).where(eq(canonicalStockMovements.companyId, companyId))
    ).toHaveLength(1);
    const audits = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.companyId, companyId), eq(auditLog.tableName, "hmd_stock_adjustment_reversal")));
    expect(audits).toHaveLength(1);
    expect(audits[0].recordIdentifier).toBe("hmd-adjustment-reverse-1");
    expect(await db.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId))).toHaveLength(2);
    expect(
      await db
        .select()
        .from(users)
        .where(inArray(users.id, [actorId, approverId]))
    ).toHaveLength(2);
  });
});
