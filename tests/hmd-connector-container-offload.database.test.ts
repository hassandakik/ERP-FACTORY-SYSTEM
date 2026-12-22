import { withConcurrentExecution } from "./helpers/hmdConcurrentExecution";
import { requirePresent } from "../server/lib/requirePresent";
import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdInventoryMutationBindings } from "../server/services/hmdConnector/inventoryMutationBindings";
import {
  auditLog,
  companies,
  containerOffloads,
  containers,
  glInventoryCutovers,
  inventory,
  ledgerAccounts,
  locations,
  poLineItems,
  purchaseOrders,
  stockItems,
  suppliers,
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
const actorId = `hmd-offload-actor-${suffix}`;
const approverId = `hmd-offload-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let locationId = 0;
let otherLocationId = 0;
let itemId = 0;
let containerId = 0;
let dutiesFundingAccountId = 0;
let transportFundingAccountId = 0;
let officeAssetAccountId = 0;
let officeCashAccountId = 0;
let additionalFundingAccountId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "offload-auth-1",
  enrollmentEpoch: "offload-enrollment-1",
  clientId: "hmd-offload-client",
  familyId: "hmd-offload-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "offload-approver-auth-1" });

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
    throw new Error("HMD offload tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 12 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-offload-${suffix}`, name: `HMD offload synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-offload-other-${suffix}`, name: `HMD offload other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const createdLocations = await db
    .insert(locations)
    .values([
      { companyId, code: `hmd-offload-${suffix}`, name: "HMD synthetic offload location" },
      { companyId: otherCompanyId, code: `hmd-offload-other-${suffix}`, name: "HMD other offload location" },
    ])
    .returning();
  locationId = createdLocations[0].id;
  otherLocationId = createdLocations[1].id;
  const [item] = await db
    .insert(stockItems)
    .values({ companyId, code: `HMD-OFF-${suffix}`, name: "HMD synthetic offload stock", uom: "EA", active: true })
    .returning();
  itemId = item.id;
  await db.insert(inventory).values({
    companyId,
    locationId,
    stockItemId: itemId,
    quantity: "0.000",
    averageRate: "0.0000000",
    totalValue: "0.00",
  });
  const [supplier] = await db
    .insert(suppliers)
    .values({
      companyId,
      code: `HMD-OFF-${suffix}`,
      legalName: "HMD synthetic offload supplier",
      email: "offload@example.invalid",
    })
    .returning();
  const [container] = await db
    .insert(containers)
    .values({
      companyId,
      containerNumber: `HMD-OFF-${suffix}`,
      supplierId: supplier.id,
      importDate: "2026-01-01",
      status: "OTW",
      chargesTotal: "0.00",
    })
    .returning();
  containerId = container.id;
  const [po] = await db
    .insert(purchaseOrders)
    .values({ companyId, poNumber: `HMD-OFF-PO-${suffix}`, containerId, supplierId: supplier.id, currency: "USD" })
    .returning();
  await db.insert(poLineItems).values({
    poId: po.id,
    stockItemId: itemId,
    itemName: "HMD synthetic offload line",
    quantity: "10.000",
    rate: "7.00",
    lineTotal: "70.00",
  });
  const accounts = await db
    .insert(ledgerAccounts)
    .values([
      { companyId, code: "INVENTORY", name: "Inventory", accountType: "Asset", openingBalanceSide: "Dr" },
      { companyId, code: "GOODS_IN_TRANSIT", name: "Goods in Transit", accountType: "Asset", openingBalanceSide: "Dr" },
      { companyId, code: "PURCHASES", name: "Purchases", accountType: "Expense", openingBalanceSide: "Dr" },
      { companyId, code: "COGS", name: "Cost of Goods Sold", accountType: "Expense", openingBalanceSide: "Dr" },
      {
        companyId,
        code: "IMPORT_CHARGES",
        name: "Import Charges",
        accountType: "Direct Expense",
        openingBalanceSide: "Dr",
      },
      { companyId, code: "DUTIES", name: "Duties", accountType: "Direct Expense", openingBalanceSide: "Dr" },
      {
        companyId,
        code: "TRANSPORT",
        name: "Transport Charges",
        accountType: "Direct Expense",
        openingBalanceSide: "Dr",
      },
      {
        companyId,
        code: "TRANSFER_CHARGES",
        name: "Transfer Charges",
        accountType: "Direct Expense",
        openingBalanceSide: "Dr",
      },
      {
        companyId,
        code: "TRANSFER_PAYABLE",
        name: "Transfer Payable",
        accountType: "Liability",
        openingBalanceSide: "Cr",
      },
      {
        companyId,
        code: "ADDITIONAL_CHARGES",
        name: "Additional Charges",
        accountType: "Direct Expense",
        openingBalanceSide: "Dr",
      },
      {
        companyId,
        code: `DUTY-FUND-${suffix}`,
        name: "Duties funding",
        accountType: "Liability",
        openingBalanceSide: "Cr",
      },
      {
        companyId,
        code: `TRANS-FUND-${suffix}`,
        name: "Transport funding",
        accountType: "Liability",
        openingBalanceSide: "Cr",
      },
      {
        companyId,
        code: `OFFICE-ASSET-${suffix}`,
        name: "Office asset",
        accountType: "Asset",
        openingBalanceSide: "Dr",
      },
      { companyId, code: `OFFICE-CASH-${suffix}`, name: "Office cash", accountType: "Asset", openingBalanceSide: "Dr" },
      {
        companyId,
        code: `ADDITIONAL-FUND-${suffix}`,
        name: "Additional funding",
        accountType: "Liability",
        openingBalanceSide: "Cr",
      },
    ])
    .returning({ id: ledgerAccounts.id, code: ledgerAccounts.code });
  dutiesFundingAccountId = requirePresent(accounts.find((account) => account.code === `DUTY-FUND-${suffix}`)).id;
  transportFundingAccountId = requirePresent(accounts.find((account) => account.code === `TRANS-FUND-${suffix}`)).id;
  officeAssetAccountId = requirePresent(accounts.find((account) => account.code === `OFFICE-ASSET-${suffix}`)).id;
  officeCashAccountId = requirePresent(accounts.find((account) => account.code === `OFFICE-CASH-${suffix}`)).id;
  additionalFundingAccountId = requirePresent(
    accounts.find((account) => account.code === `ADDITIONAL-FUND-${suffix}`)
  ).id;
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
    "DROP TRIGGER IF EXISTS hmd_force_offload_security_audit_failure ON hmd_connector_security_audit"
  );
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_offload_security_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD canonical container offload and reversal on PostgreSQL", () => {
  it("binds exact approval to balanced stock-in, rolls back, prevents duplicates and reverses exact persisted effects", async () => {
    const layer = createPhase7Inventory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: createHmdInventoryMutationBindings({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.20.0");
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
          if (token !== "hmd-offload-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const approve = async (tool: string, exactInput: Record<string, unknown>, idempotencyKey: string) => {
      const pending = await registry.call(service, "hmd-offload-token", `hmd_inventory_${tool}_prepare`, {
        companyId,
        input: exactInput,
        idempotencyKey,
      });
      const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
      await service.decideApproval(
        { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
        "verified-browser-proof"
      );
      return pending.approvalId;
    };
    const request = {
      containerId,
      locationId,
      businessDate: new Date().toISOString().slice(0, 10),
      currency: "USD",
      duties: "10.00",
      dutiesAccountId: dutiesFundingAccountId,
      transportFees: "5.00",
      transportAccountId: transportFundingAccountId,
      officeCharges: "4.00",
      officeChargesAccountId: officeAssetAccountId,
      officeCashAccountId,
      transferCharges: "3.00",
      additionalCharges: [
        { description: "Synthetic inspection", amount: "2.00", accountId: additionalFundingAccountId },
      ],
      reason: "Synthetic approved first offload",
    };

    const foreign = await registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_preview", {
      companyId,
      input: { ...request, locationId: otherLocationId },
    });
    expect(foreign.data).toEqual({ status: "blocked", code: "invalid_location" });

    const preview = (
      await registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_preview", {
        companyId,
        input: request,
      })
    ).data;
    expect(preview.plan.effect.stock).toEqual([
      {
        stockItemId: itemId,
        locationId,
        beforeQuantity: "0.000",
        afterQuantity: "10.000",
        beforeValue: "0.00",
        afterValue: "94.00",
      },
    ]);
    expect(preview.plan.effect.journals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ side: "debit", amount: "94.00" }),
        expect.objectContaining({ side: "credit", amount: "70.00" }),
        expect.objectContaining({ side: "debit", amount: "10.00" }),
        expect.objectContaining({ side: "credit", amount: "10.00" }),
      ])
    );
    const exactInput = { previewId: preview.previewId, plan: preview.plan };
    const approvalId = await approve("container_offload", exactInput, "hmd-offload-exact-1");

    const altered = structuredClone(exactInput);
    altered.plan.request.locationId = otherLocationId;
    await expect(
      registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_execute", {
        companyId,
        input: altered,
        idempotencyKey: "hmd-offload-exact-1",
        approvalId,
      })
    ).rejects.toThrow();
    expect(await balance()).toMatchObject({ quantity: "0.000", totalValue: "0.00" });

    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(
      registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-offload-exact-1",
        approvalId,
      })
    ).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));

    await db.update(ledgerAccounts).set({ active: false }).where(eq(ledgerAccounts.id, additionalFundingAccountId));
    await expect(
      registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-offload-exact-1",
        approvalId,
      })
    ).rejects.toThrow();
    expect(await balance()).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
    await db.update(ledgerAccounts).set({ active: true }).where(eq(ledgerAccounts.id, additionalFundingAccountId));

    await isolated.query(`CREATE FUNCTION hmd_force_offload_security_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD offload security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_offload_security_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_offload_security_audit_failure()`);
    await expect(
      registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-offload-exact-1",
        approvalId,
      })
    ).rejects.toThrow("forced HMD offload security audit failure");
    expect(await balance()).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
    expect(
      await db.select().from(containerOffloads).where(eq(containerOffloads.containerId, containerId))
    ).toHaveLength(0);
    expect((await db.select().from(containers).where(eq(containers.id, containerId)))[0].status).toBe("OTW");
    await isolated.query("DROP TRIGGER hmd_force_offload_security_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_offload_security_audit_failure()");

    const execute = () =>
      registry.call(service, "hmd-offload-token", "hmd_inventory_container_offload_execute", {
        companyId,
        input: exactInput,
        idempotencyKey: "hmd-offload-exact-1",
        approvalId,
      });
    const concurrent = await store.race(execute);
    expect(concurrent.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect((await execute()).replayed).toBe(true);
    expect(await balance()).toMatchObject({ quantity: "10.000", totalValue: "94.00" });

    const [offload] = await db.select().from(containerOffloads).where(eq(containerOffloads.containerId, containerId));
    expect(offload).toMatchObject({ locationId, totalBales: "10.000", totalCharges: "24.00" });
    const liveJournalRows = await db
      .select({
        voucherId: vouchers.id,
        voucherNumber: vouchers.voucherNumber,
        debit: voucherEntries.debitAmount,
        credit: voucherEntries.creditAmount,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
      .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt)));
    expect(liveJournalRows).toHaveLength(17);
    expect(new Set(liveJournalRows.map((row) => row.voucherNumber))).toEqual(
      new Set([
        `STOCK-IN-${containerId}-${offload.id}`,
        `DUTY-HMD-OFF-${suffix}-${containerId}`,
        `TRANS-HMD-OFF-${suffix}-${containerId}`,
        `OFFICE-HMD-OFF-${suffix}-${containerId}`,
        `XFER-HMD-OFF-${suffix}-${containerId}`,
        `CHG-HMD-OFF-${suffix}-${containerId}-0`,
      ])
    );
    for (const voucherNumber of new Set(liveJournalRows.map((row) => row.voucherNumber))) {
      const rows = liveJournalRows.filter((row) => row.voucherNumber === voucherNumber);
      const debit = rows.reduce((sum, row) => sum + Number(row.debit), 0);
      const credit = rows.reduce((sum, row) => sum + Number(row.credit), 0);
      expect(debit).toBeGreaterThan(0);
      expect(debit).toBe(credit);
    }

    const reverseRequest = {
      containerId,
      offloadId: offload.id,
      businessDate: request.businessDate,
      reason: "Synthetic exact offload reversal",
    };
    const reversePreview = (
      await registry.call(service, "hmd-offload-token", "hmd_inventory_offload_reverse_preview", {
        companyId,
        input: reverseRequest,
      })
    ).data;
    expect(reversePreview.plan.effect.stock).toEqual([
      {
        stockItemId: itemId,
        locationId,
        beforeQuantity: "10.000",
        afterQuantity: "0.000",
        beforeValue: "94.00",
        afterValue: "0.00",
      },
    ]);
    expect(reversePreview.plan.effect.originalStock).toEqual([
      { stockItemId: itemId, locationId, quantityDelta: "10.000", valueDelta: "94.00" },
    ]);
    expect(reversePreview.plan.effect.retirements).toHaveLength(6);
    const reverseInput = { previewId: reversePreview.previewId, plan: reversePreview.plan };
    const reverseApprovalId = await approve("offload_reverse", reverseInput, "hmd-offload-reverse-1");
    const reversed = await registry.call(service, "hmd-offload-token", "hmd_inventory_offload_reverse_execute", {
      companyId,
      input: reverseInput,
      idempotencyKey: "hmd-offload-reverse-1",
      approvalId: reverseApprovalId,
    });
    expect(reversed.replayed).toBe(false);
    expect(
      (
        await registry.call(service, "hmd-offload-token", "hmd_inventory_offload_reverse_execute", {
          companyId,
          input: reverseInput,
          idempotencyKey: "hmd-offload-reverse-1",
          approvalId: reverseApprovalId,
        })
      ).replayed
    ).toBe(true);
    expect(await balance()).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
    expect(
      await db.select().from(containerOffloads).where(eq(containerOffloads.containerId, containerId))
    ).toHaveLength(0);
    expect((await db.select().from(containers).where(eq(containers.id, containerId)))[0]).toMatchObject({
      status: "OTW",
      offloadDate: null,
    });
    const retired = await db
      .select({ id: vouchers.id, deletedAt: vouchers.deletedAt })
      .from(vouchers)
      .where(inArray(vouchers.id, [...new Set(liveJournalRows.map((row) => row.voucherId))]));
    expect(retired).toHaveLength(6);
    expect(retired.every((voucher) => voucher.deletedAt !== null)).toBe(true);
    const audits = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.companyId, companyId),
          inArray(auditLog.tableName, ["hmd_container_offload", "hmd_container_offload_reversal"])
        )
      );
    expect(audits.map((row) => row.tableName).sort()).toEqual([
      "hmd_container_offload",
      "hmd_container_offload_reversal",
    ]);
  }, 120_000);
});
