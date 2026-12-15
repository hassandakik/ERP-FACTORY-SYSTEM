import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdInventoryMutationBindings } from "../server/services/hmdConnector/inventoryMutationBindings";
import {
  companies,
  containerOffloads,
  containers,
  inventory,
  locations,
  roleFeaturePermissions,
  stockItems,
  suppliers,
  userCompanyRoles,
  users,
} from "../shared/schema";
import { createPhase7Inventory, ERP_COMMIT } from "../../hmd-system-connector/src/inventory/index.mjs";
import { buildMcpRegistry } from "../../hmd-system-connector/src/mcp/registry.mjs";
import { createNodeSecurityCrypto } from "../../hmd-system-connector/src/security/node-crypto.mjs";
import type { Intent } from "../../hmd-system-connector/src/security/index.mjs";
import { createOperationService } from "../../hmd-system-connector/src/security/operations.mjs";
import { createPostgresSecurityStore } from "../../hmd-system-connector/src/security/postgres-store.mjs";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-inventory-read-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let stockItemId = 0;
let otherStockItemId = 0;
let locationId = 0;
let otherLocationId = 0;
let containerId = 0;
let otherContainerId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "inventory-read-auth-1",
  enrollmentEpoch: "inventory-read-enrollment-1",
  clientId: "hmd-inventory-read-client",
  familyId: "hmd-inventory-read-family",
  resource: "https://hmd-test.invalid/mcp",
});

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD inventory read tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");

  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-read-${suffix}`, name: `HMD read synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-read-other-${suffix}`, name: `HMD read other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;

  const createdLocations = await db
    .insert(locations)
    .values([
      { companyId, code: `READ-${suffix}`, name: "Synthetic read location" },
      { companyId: otherCompanyId, code: `READ-OTHER-${suffix}`, name: "Other read location" },
    ])
    .returning();
  locationId = createdLocations[0].id;
  otherLocationId = createdLocations[1].id;

  const createdItems = await db
    .insert(stockItems)
    .values([
      { companyId, code: `READ-${suffix}`, name: "Synthetic read stock", uom: "EA" },
      { companyId: otherCompanyId, code: `READ-OTHER-${suffix}`, name: "Other read stock", uom: "EA" },
    ])
    .returning();
  stockItemId = createdItems[0].id;
  otherStockItemId = createdItems[1].id;
  await db.insert(inventory).values([
    { companyId, locationId, stockItemId, quantity: "12.500", averageRate: "4.0000000", totalValue: "50.00" },
    {
      companyId: otherCompanyId,
      locationId: otherLocationId,
      stockItemId: otherStockItemId,
      quantity: "99.000",
      averageRate: "9.0000000",
      totalValue: "891.00",
    },
  ]);

  const createdSuppliers = await db
    .insert(suppliers)
    .values([
      { companyId, code: `READ-${suffix}`, legalName: "Synthetic read supplier", email: "read@example.invalid" },
      {
        companyId: otherCompanyId,
        code: `READ-OTHER-${suffix}`,
        legalName: "Other read supplier",
        email: "other-read@example.invalid",
      },
    ])
    .returning();
  const createdContainers = await db
    .insert(containers)
    .values([
      {
        companyId,
        containerNumber: `HMD-READ-${suffix}`,
        supplierId: createdSuppliers[0].id,
        importDate: "2026-01-01",
        status: "Offloaded",
      },
      {
        companyId: otherCompanyId,
        containerNumber: `HMD-READ-OTHER-${suffix}`,
        supplierId: createdSuppliers[1].id,
        importDate: "2026-01-01",
        status: "Offloaded",
      },
    ])
    .returning();
  containerId = createdContainers[0].id;
  otherContainerId = createdContainers[1].id;
  await db.insert(containerOffloads).values([
    {
      containerId,
      locationId,
      duties: "10.00",
      transportFees: "20.00",
      officeCharges: "5.00",
      transferCharges: "2.00",
      totalCharges: "37.00",
      totalBales: "12.500",
      additionalCostPerBale: "2.96",
    },
    {
      containerId: otherContainerId,
      locationId: otherLocationId,
      duties: "90.00",
      totalCharges: "90.00",
      totalBales: "10.000",
      additionalCostPerBale: "9.00",
    },
  ]);

  await db.insert(users).values({ id: actorId, username: actorId, password: "synthetic-not-a-login", active: true });
  await db.insert(userCompanyRoles).values({ userId: actorId, companyId, role: "Normal User" });
  await db.insert(roleFeaturePermissions).values([
    { companyId, role: "Normal User", featureKey: "mod_inventory", enabled: true },
    { companyId, role: "Normal User", featureKey: "fld_total_value", enabled: true },
  ]);
});

afterAll(async () => {
  if (isolated) await isolated.end();
});

describe("HMD canonical inventory reads on PostgreSQL", () => {
  it("keeps stock and offload charges company-scoped and fails closed after permission revocation", async () => {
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
          if (token !== "hmd-inventory-read-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const read = (tool: string, targetCompanyId: number, input: Record<string, unknown>) =>
      registry.call(service, "hmd-inventory-read-token", tool, { companyId: targetCompanyId, input });

    await expect(
      read("hmd_inventory_stock_read", companyId, { stockItemId: otherStockItemId, locationId })
    ).rejects.toThrow();
    await expect(
      read("hmd_inventory_stock_read", companyId, { stockItemId, locationId: otherLocationId })
    ).rejects.toThrow();
    await expect(
      read("hmd_inventory_offload_charges_read", companyId, { containerId: otherContainerId })
    ).rejects.toThrow();
    await expect(
      read("hmd_inventory_stock_read", otherCompanyId, {
        stockItemId: otherStockItemId,
        locationId: otherLocationId,
      })
    ).rejects.toThrow();

    const stock = await read("hmd_inventory_stock_read", companyId, { stockItemId, locationId });
    expect(stock.data).toMatchObject({ companyId, stockItemId, locationId, quantity: "12.500", value: "50.00" });
    expect(stock.data.revision).toMatch(/^hmd-[a-f0-9]{64}$/);

    const charges = await read("hmd_inventory_offload_charges_read", companyId, { containerId });
    expect(charges.data).toEqual({
      companyId,
      containerId,
      revision: expect.stringMatching(/^hmd-[a-f0-9]{64}$/),
      currency: "USD",
      duties: "10.00",
      transportFees: "20.00",
      officeCharges: "5.00",
      transferCharges: "2.00",
      totalCharges: "37.00",
    });

    await db
      .update(roleFeaturePermissions)
      .set({ enabled: false })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "mod_inventory")
        )
      );
    await expect(read("hmd_inventory_stock_read", companyId, { stockItemId, locationId })).rejects.toThrow();
    await expect(read("hmd_inventory_offload_charges_read", companyId, { containerId })).rejects.toThrow();

    await db
      .update(roleFeaturePermissions)
      .set({ enabled: true })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "mod_inventory")
        )
      );
    await db
      .update(userCompanyRoles)
      .set({ role: "POS" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(read("hmd_inventory_stock_read", companyId, { stockItemId, locationId })).rejects.toThrow();
  });
});
