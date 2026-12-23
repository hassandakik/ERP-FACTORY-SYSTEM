import { withConcurrentExecution } from "./helpers/hmdConcurrentExecution";
import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdInventoryMutationBindings } from "../server/services/hmdConnector/inventoryMutationBindings";
import {
  auditLog,
  companies,
  glInventoryCutovers,
  inventory,
  inventoryValueMovements,
  ledgerAccounts,
  locations,
  stockItems,
  userCompanyRoles,
  users,
  voucherEntries,
  vouchers,
} from "../shared/schema";
import { createPhase7Inventory, ERP_COMMIT } from "hmd-system-connector/inventory";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-adjust-actor-${suffix}`;
const approverId = `hmd-adjust-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let locationId = 0;
let otherLocationId = 0;
let itemId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "adjust-auth-1",
  enrollmentEpoch: "adjust-enrollment-1",
  clientId: "hmd-adjust-client",
  familyId: "hmd-adjust-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "adjust-approver-auth-1" });

async function balance() {
  const [row] = await db
    .select({ quantity: inventory.quantity, averageRate: inventory.averageRate, totalValue: inventory.totalValue })
    .from(inventory)
    .where(
      and(eq(inventory.companyId, companyId), eq(inventory.locationId, locationId), eq(inventory.stockItemId, itemId))
    );
  return row;
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD stock-adjustment tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-adjust-${suffix}`, name: `HMD adjustment synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-adjust-other-${suffix}`, name: `HMD adjustment other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const createdLocations = await db
    .insert(locations)
    .values([
      { companyId, code: `hmd-adjust-${suffix}`, name: "HMD synthetic adjustment location" },
      { companyId: otherCompanyId, code: `hmd-adjust-other-${suffix}`, name: "HMD other adjustment location" },
    ])
    .returning();
  locationId = createdLocations[0].id;
  otherLocationId = createdLocations[1].id;
  const [item] = await db
    .insert(stockItems)
    .values({ companyId, code: `HMD-ADJ-${suffix}`, name: "HMD synthetic adjustment stock", uom: "EA", active: true })
    .returning();
  itemId = item.id;
  await db.insert(inventory).values({
    companyId,
    locationId,
    stockItemId: itemId,
    quantity: "10.000",
    averageRate: "5.0000000",
    totalValue: "50.00",
  });
  await db.insert(ledgerAccounts).values([
    { companyId, code: "INVENTORY", name: "Inventory", accountType: "Asset", openingBalanceSide: "Dr" },
    {
      companyId,
      code: "INVENTORY_ADJUSTMENT",
      name: "Inventory Adjustment",
      accountType: "Expense",
      openingBalanceSide: "Dr",
    },
  ]);
  await db.insert(glInventoryCutovers).values({
    companyId,
    effectiveFrom: "2000-01-01",
    status: "ACTIVE",
    openingPlan: { qualification: true },
    appliedBy: actorId,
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
    "DROP TRIGGER IF EXISTS hmd_force_adjust_security_audit_failure ON hmd_connector_security_audit"
  );
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_adjust_security_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD public canonical stock-adjustment binding on PostgreSQL", () => {
  it("binds exact approval to quantity, valuation and journal with revocation, rollback and replay safety", async () => {
    const layer = createPhase7Inventory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: createHmdInventoryMutationBindings({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.17.0");
    const store = withConcurrentExecution(createPostgresSecurityStore(isolated));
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
          if (token !== "hmd-adjust-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const request = {
      stockItemId: itemId,
      locationId,
      direction: "add",
      quantity: "2.000",
      businessDate: new Date().toISOString().slice(0, 10),
      reason: "Synthetic approved inventory correction",
    };
    const before = await balance();

    const foreign = await registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_preview", {
      companyId,
      input: { ...request, locationId: otherLocationId },
    });
    expect(foreign.data).toEqual({ status: "blocked", code: "invalid_location" });

    const preview = (
      await registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_preview", {
        companyId,
        input: request,
      })
    ).data;
    expect(preview.plan.effect.stock).toEqual([
      {
        stockItemId: itemId,
        locationId,
        beforeQuantity: "10.000",
        afterQuantity: "12.000",
        beforeValue: "50.00",
        afterValue: "60.00",
      },
    ]);
    expect(preview.plan.effect.journals).toHaveLength(2);
    const exactInput = { previewId: preview.previewId, plan: preview.plan };
    const pending = await registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_prepare", {
      companyId,
      input: exactInput,
      idempotencyKey: "hmd-adjust-exact-1",
    });
    const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );

    const altered = structuredClone(exactInput);
    altered.plan.request.quantity = "3.000";
    await expect(
      registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_execute", {
        companyId,
        input: altered,
        idempotencyKey: "hmd-adjust-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    expect(await balance()).toEqual(before);

    await db
      .update(inventory)
      .set({ quantity: "11.000", totalValue: "55.00" })
      .where(
        and(eq(inventory.companyId, companyId), eq(inventory.locationId, locationId), eq(inventory.stockItemId, itemId))
      );
    await expect(
      registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjust-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    expect(await balance()).toEqual({ quantity: "11.000", averageRate: "5.0000000", totalValue: "55.00" });
    await db
      .update(inventory)
      .set({ quantity: "10.000", totalValue: "50.00" })
      .where(
        and(eq(inventory.companyId, companyId), eq(inventory.locationId, locationId), eq(inventory.stockItemId, itemId))
      );

    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(
      registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjust-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    expect(await balance()).toEqual(before);

    await isolated.query(`CREATE FUNCTION hmd_force_adjust_security_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD adjustment security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_adjust_security_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_adjust_security_audit_failure()`);
    await expect(
      registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjust-exact-1",
        approvalId: pending.approvalId,
      })
    ).rejects.toThrow("forced HMD adjustment security audit failure");
    expect(await balance()).toEqual(before);
    expect(await db.select().from(vouchers).where(eq(vouchers.companyId, companyId))).toHaveLength(0);
    await isolated.query("DROP TRIGGER hmd_force_adjust_security_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_adjust_security_audit_failure()");

    const execute = () =>
      registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-adjust-exact-1",
        approvalId: pending.approvalId,
      });
    const concurrent = await store.race(execute);
    expect(concurrent.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(
      (concurrent.find((result) => result.status === "fulfilled") as PromiseFulfilledResult<{ replayed: boolean }>)
        .value.replayed
    ).toBe(false);
    expect((await execute()).replayed).toBe(true);
    expect(await balance()).toEqual({ quantity: "12.000", averageRate: "5.0000000", totalValue: "60.00" });

    const journalRows = await db
      .select({
        voucherNumber: vouchers.voucherNumber,
        debit: voucherEntries.debitAmount,
        credit: voucherEntries.creditAmount,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
      .where(eq(vouchers.companyId, companyId));
    expect(journalRows).toHaveLength(2);
    expect(journalRows.map((row) => [row.debit, row.credit])).toEqual([
      ["10.00", "0.00"],
      ["0.00", "10.00"],
    ]);
    expect(new Set(journalRows.map((row) => row.voucherNumber)).size).toBe(1);
    const audits = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.companyId, companyId),
          inArray(auditLog.tableName, ["inventory", "inventory_movement_journal", "hmd_stock_adjustment"])
        )
      );
    expect(audits.filter((row) => row.tableName === "inventory")).toHaveLength(1);
    expect(audits.filter((row) => row.tableName === "inventory_movement_journal")).toHaveLength(1);
    expect(audits.filter((row) => row.tableName === "hmd_stock_adjustment")).toHaveLength(1);

    const subtractRequest = { ...request, direction: "subtract", quantity: "1.000", reason: "Synthetic stock issue" };
    const subtractPreview = (
      await registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_preview", {
        companyId,
        input: subtractRequest,
      })
    ).data;
    expect(subtractPreview.plan.effect.stock[0]).toMatchObject({
      beforeQuantity: "12.000",
      afterQuantity: "11.000",
      beforeValue: "60.00",
      afterValue: "55.00",
    });
    expect(subtractPreview.plan.effect.journals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ side: "credit", amount: "5.00" }),
        expect.objectContaining({ side: "debit", amount: "5.00" }),
      ])
    );
    const subtractInput = { previewId: subtractPreview.previewId, plan: subtractPreview.plan };
    const subtractPending = await registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_prepare", {
      companyId,
      input: subtractInput,
      idempotencyKey: "hmd-adjust-subtract-1",
    });
    const subtractReview = await service.reviewApproval(subtractPending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: subtractPending.approvalId, fingerprint: subtractReview.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );
    expect(
      (
        await registry.call(service, "hmd-adjust-token", "hmd_inventory_stock_adjust_execute", {
          companyId,
          input: subtractInput,
          idempotencyKey: "hmd-adjust-subtract-1",
          approvalId: subtractPending.approvalId,
        })
      ).replayed
    ).toBe(false);
    expect(await balance()).toEqual({ quantity: "11.000", averageRate: "5.0000000", totalValue: "55.00" });
    const movements = await db
      .select()
      .from(inventoryValueMovements)
      .where(
        and(
          eq(inventoryValueMovements.companyId, companyId),
          eq(inventoryValueMovements.stockItemId, itemId),
          eq(inventoryValueMovements.locationId, locationId)
        )
      )
      .orderBy(inventoryValueMovements.id);
    expect(movements.map((m) => [m.quantityDelta, m.valueDelta])).toEqual([
      ["2.000", "10.00"],
      ["-1.000", "-5.00"],
    ]);
    const closing = await balance();
    expect(movements.reduce((sum, m) => sum + Number(m.quantityDelta), Number(before.quantity))).toBe(
      Number(closing.quantity)
    );
    expect(movements.reduce((sum, m) => sum + Number(m.valueDelta), Number(before.totalValue))).toBe(
      Number(closing.totalValue)
    );
    const lines = await db
      .select({
        number: vouchers.voucherNumber,
        debit: voucherEntries.debitAmount,
        credit: voucherEntries.creditAmount,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
      .where(eq(vouchers.companyId, companyId));
    expect(lines).toHaveLength(4);
    for (const movement of movements) {
      const pair = lines.filter((line) => line.number === movement.sourceNumber);
      expect(pair).toHaveLength(2);
      for (const side of ["debit", "credit"] as const)
        expect(pair.reduce((sum, line) => sum + Number(line[side]), 0)).toBe(Math.abs(Number(movement.valueDelta)));
    }
  });
});
