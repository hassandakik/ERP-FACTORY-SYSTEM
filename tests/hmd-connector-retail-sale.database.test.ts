import { requirePresent } from "../server/lib/requirePresent";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdRetailSaleBindings } from "../server/services/hmdConnector/retailSaleBindings";
import { loadRetailSaleHistory } from "../server/services/retail/retail-sale/loadRetailSaleHistory";
import { loadSaleResponse } from "../server/services/retail/retail-sale/retailSaleService";
import {
  accessPolicyVersions,
  accessRoleRules,
  accessRoleTemplates,
  companies,
  locations,
  posShifts,
  retailPosReturnItems,
  retailPosReturns,
  retailPosSaleItems,
  retailPosSales,
  retailProductVariants,
  retailProducts,
  roleFeaturePermissions,
  userCompanyRoles,
  userSecurityPermissions,
  users,
} from "../shared/schema";
import { createPhase10Remaining, ERP_COMMIT } from "hmd-system-connector/remaining";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-sale-actor-${suffix}`;
const approverId = `hmd-sale-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let locationId = 0;
let restrictedLocationId = 0;
let otherLocationId = 0;
let saleId = 0;
let restrictedSaleId = 0;
let foreignSaleId = 0;
let noShiftSaleId = 0;
let emptySaleId = 0;
let saleItemIds: number[] = [];
let variantIds: number[] = [];
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "sale-auth-1",
  enrollmentEpoch: "sale-enrollment-1",
  clientId: "hmd-sale-client",
  familyId: "hmd-sale-family",
  resource: "https://hmd-test.invalid/mcp",
});

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD Retail sale tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");

  const companyRows = await db
    .insert(companies)
    .values([
      { code: `HMD-SALE-${suffix}`, name: `HMD sale synthetic ${suffix}`, companyType: "retail", baseCurrency: "USD" },
      {
        code: `HMD-SALE-OTHER-${suffix}`,
        name: `HMD sale other ${suffix}`,
        companyType: "retail",
        baseCurrency: "USD",
      },
    ])
    .returning({ id: companies.id });
  companyId = companyRows[0].id;
  otherCompanyId = companyRows[1].id;

  const locationRows = await db
    .insert(locations)
    .values([
      { companyId, code: `SALE-${suffix}`, name: "HMD sale assigned" },
      { companyId, code: `SALE-RESTRICTED-${suffix}`, name: "HMD sale restricted" },
      { companyId: otherCompanyId, code: `SALE-OTHER-${suffix}`, name: "HMD sale foreign" },
    ])
    .returning({ id: locations.id });
  [locationId, restrictedLocationId, otherLocationId] = locationRows.map((row) => row.id);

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
  await db.insert(userSecurityPermissions).values({
    userId: actorId,
    companyId,
    permission: "inventory.cost.view",
    grantedBy: approverId,
  });

  const shifts = await db
    .insert(posShifts)
    .values([
      { companyId, locationId, userId: actorId, username: actorId, status: "closed" },
      { companyId, locationId: restrictedLocationId, userId: approverId, username: approverId, status: "closed" },
      {
        companyId: otherCompanyId,
        locationId: otherLocationId,
        userId: approverId,
        username: approverId,
        status: "closed",
      },
    ])
    .returning({ id: posShifts.id });

  const products = await db
    .insert(retailProducts)
    .values([
      { companyId, code: `SALE-PRODUCT-${suffix}`, name: "HMD synthetic sale product" },
      { companyId: otherCompanyId, code: `SALE-OTHER-PRODUCT-${suffix}`, name: "HMD foreign sale product" },
    ])
    .returning({ id: retailProducts.id });
  const variants = await db
    .insert(retailProductVariants)
    .values([
      {
        companyId,
        productId: products[0].id,
        color: "Black",
        size: "M",
        barcode: `SALE-A-${suffix}`,
        sku: `SALE-A-${suffix}`,
        cost: "4.000000",
        sellingPrice: "12.500000",
      },
      {
        companyId,
        productId: products[0].id,
        color: "Blue",
        size: "L",
        barcode: `SALE-B-${suffix}`,
        sku: `SALE-B-${suffix}`,
        cost: "3.000000",
        sellingPrice: "5.000000",
      },
      {
        companyId: otherCompanyId,
        productId: products[1].id,
        color: "Red",
        size: "S",
        barcode: `SALE-OTHER-${suffix}`,
        sku: `SALE-OTHER-${suffix}`,
        cost: "6.000000",
        sellingPrice: "11.000000",
      },
    ])
    .returning({ id: retailProductVariants.id });
  variantIds = variants.map((row) => row.id);

  const sales = await db
    .insert(retailPosSales)
    .values([
      {
        companyId,
        locationId,
        shiftId: shifts[0].id,
        idempotencyKey: `sale-${suffix}`,
        status: "completed",
        listSubtotal: "30",
        subtotal: "30",
        totalAmount: "30",
        customerName: "Do not expose",
        createdBy: actorId,
        notes: "Do not expose",
      },
      {
        companyId,
        locationId: restrictedLocationId,
        shiftId: shifts[1].id,
        idempotencyKey: `sale-restricted-${suffix}`,
        status: "completed",
        listSubtotal: "1",
        subtotal: "1",
        totalAmount: "1",
        createdBy: approverId,
      },
      {
        companyId: otherCompanyId,
        locationId: otherLocationId,
        shiftId: shifts[2].id,
        idempotencyKey: `sale-foreign-${suffix}`,
        status: "completed",
        listSubtotal: "11",
        subtotal: "11",
        totalAmount: "11",
        createdBy: approverId,
      },
      {
        companyId,
        locationId,
        shiftId: null,
        idempotencyKey: `sale-no-shift-${suffix}`,
        status: "completed",
        listSubtotal: "5",
        subtotal: "5",
        totalAmount: "5",
        createdBy: actorId,
      },
      {
        companyId,
        locationId,
        shiftId: shifts[0].id,
        idempotencyKey: `sale-empty-${suffix}`,
        status: "completed",
        listSubtotal: "0",
        subtotal: "0",
        totalAmount: "0",
        createdBy: actorId,
      },
    ])
    .returning({ id: retailPosSales.id });
  [saleId, restrictedSaleId, foreignSaleId, noShiftSaleId, emptySaleId] = sales.map((row) => row.id);

  const saleItems = await db
    .insert(retailPosSaleItems)
    .values([
      {
        companyId,
        saleId,
        variantId: variants[0].id,
        quantity: "2",
        returnedQuantity: "1",
        originalUnitPrice: "12.5",
        unitPrice: "12.5",
        grossUnitPrice: "12.5",
        lineTotal: "25",
        unitCost: "4",
      },
      {
        companyId,
        saleId,
        variantId: variants[1].id,
        quantity: "1",
        returnedQuantity: "0",
        originalUnitPrice: "5",
        unitPrice: "5",
        grossUnitPrice: "5",
        lineTotal: "5",
        unitCost: "3",
      },
      {
        companyId,
        saleId: restrictedSaleId,
        variantId: variants[0].id,
        quantity: "1",
        originalUnitPrice: "1",
        unitPrice: "1",
        grossUnitPrice: "1",
        lineTotal: "1",
        unitCost: "1",
      },
      {
        companyId: otherCompanyId,
        saleId: foreignSaleId,
        variantId: variants[2].id,
        quantity: "1",
        originalUnitPrice: "11",
        unitPrice: "11",
        grossUnitPrice: "11",
        lineTotal: "11",
        unitCost: "6",
      },
      {
        companyId,
        saleId: noShiftSaleId,
        variantId: variants[1].id,
        quantity: "1",
        originalUnitPrice: "5",
        unitPrice: "5",
        grossUnitPrice: "5",
        lineTotal: "5",
        unitCost: "3",
      },
    ])
    .returning({ id: retailPosSaleItems.id });
  saleItemIds = saleItems.map((row) => row.id);
  const [returned] = await db
    .insert(retailPosReturns)
    .values({
      companyId,
      saleId,
      idempotencyKey: `return-${suffix}`,
      createdBy: actorId,
      refundAmount: "12.5",
      refundTaxAmount: "0",
    })
    .returning({ id: retailPosReturns.id });
  await db.insert(retailPosReturnItems).values({
    companyId,
    returnId: returned.id,
    saleItemId: saleItems[0].id,
    variantId: variants[0].id,
    locationId,
    quantity: "1",
    unitPrice: "12.5",
    grossUnitPrice: "12.5",
    unitCost: "4",
    restocked: true,
  });
});

afterAll(async () => {
  if (isolated) await isolated.end();
});

function mount() {
  const crypto = createNodeSecurityCrypto();
  const layer = createPhase10Remaining({
    environment: "isolated",
    productionEnabled: false,
    erpCommit: ERP_COMMIT,
    bindings: createHmdRetailSaleBindings({ erpCommit: ERP_COMMIT }),
    clock: { now: () => Date.now() },
    crypto,
  });
  const registry = buildMcpRegistry(layer.tools, "0.32.0");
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
      allowApproval: async () => false,
    },
    identityService: {
      assertEnabled: async () => undefined,
      verifyBrowser: async () => actor,
      active: async () => actor,
    },
    oauth: {
      authenticate: async (_tx: unknown, token: string) => {
        if (token !== "hmd-sale-token") throw new Error("denied");
        return actor;
      },
      validateActor: async () => actor,
    },
    run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
    ttl: { approvalMs: 900_000 },
    allowSelfApproval: false,
  });
  return (targetCompanyId: number, targetSaleId: number, targetLocationId: number) =>
    registry.call(service, "hmd-sale-token", "hmd_remaining_retail_sale", {
      companyId: targetCompanyId,
      input: { saleId: targetSaleId, locationId: targetLocationId },
    });
}

async function businessState() {
  const tables = [retailPosSales, retailPosSaleItems, retailPosReturns, retailPosReturnItems];
  return Promise.all(
    tables.map(async (table) => (await db.select({ count: sql<number>`count(*)::int` }).from(table))[0].count)
  );
}

describe("HMD connector canonical Retail sale read", () => {
  it("returns one location-scoped sale with exact minimized canonical history through the public registry", async () => {
    const call = mount();
    const before = await businessState();
    const first = (await call(companyId, saleId, locationId)).data as Record<string, unknown>;
    const second = (await call(companyId, saleId, locationId)).data;
    const canonical = await loadRetailSaleHistory(companyId, saleId);
    const receipt = await loadSaleResponse(companyId, saleId);

    expect(first).toEqual(second);
    expect(first).toEqual({
      companyId,
      revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      saleId,
      locationId,
      shiftId: requirePresent(canonical).shiftId,
      currency: "USD",
      status: "completed",
      total: "30.00",
      refunded: "12.50",
      lines: [
        {
          saleItemId: saleItemIds[0],
          variantId: variantIds[0],
          soldQuantity: "2.000",
          returnedQuantity: "1.000",
          paidAmount: "25.00",
          refundedAmount: "12.50",
          cost: "8.00",
          returnedCost: "4.00",
        },
        {
          saleItemId: saleItemIds[1],
          variantId: variantIds[1],
          soldQuantity: "1.000",
          returnedQuantity: "0.000",
          paidAmount: "5.00",
          refundedAmount: "0.00",
          cost: "3.00",
          returnedCost: "0.00",
        },
      ],
    });
    expect(canonical).toMatchObject({
      saleId,
      locationId,
      shiftId: requirePresent(receipt).shiftId,
      status: requirePresent(receipt).status,
    });
    expect(
      requirePresent(receipt).items.map((line) => ({
        id: line.id,
        variantId: line.variantId,
        quantity: line.quantity,
        returnedQuantity: line.returnedQuantity,
        lineTotal: line.lineTotal,
      }))
    ).toEqual([
      { id: saleItemIds[0], variantId: variantIds[0], quantity: 2, returnedQuantity: 1, lineTotal: 25 },
      { id: saleItemIds[1], variantId: variantIds[1], quantity: 1, returnedQuantity: 0, lineTotal: 5 },
    ]);
    expect(Object.keys(first).sort()).toEqual([
      "companyId",
      "currency",
      "lines",
      "locationId",
      "refunded",
      "revision",
      "saleId",
      "shiftId",
      "status",
      "total",
    ]);
    expect(JSON.stringify(first)).not.toMatch(/Do not expose|customer|createdBy|notes|payment|sack/i);
    expect(await businessState()).toEqual(before);
  });

  it("fails closed for unsupported state and every current company, location and permission boundary", async () => {
    const call = mount();
    await expect(call(otherCompanyId, foreignSaleId, otherLocationId)).rejects.toThrow();
    await expect(call(companyId, restrictedSaleId, restrictedLocationId)).rejects.toThrow();
    await expect(call(companyId, saleId, restrictedLocationId)).rejects.toThrow();
    await expect(call(companyId, noShiftSaleId, locationId)).rejects.toThrow(/shift/i);
    await expect(call(companyId, emptySaleId, locationId)).rejects.toThrow(/line|empty/i);

    const [roleTemplate] = await db
      .insert(accessRoleTemplates)
      .values({ companyId, roleKey: "Normal User", displayName: "Normal User" })
      .returning({ id: accessRoleTemplates.id });
    await db.insert(accessRoleRules).values({
      companyId,
      roleId: roleTemplate.id,
      resourceKey: "retail.pos",
      actionKey: "view",
      decision: "deny",
      updatedBy: approverId,
    });
    await db.insert(accessPolicyVersions).values({ companyId, revision: 1, mode: "active", updatedBy: approverId });
    const previousV2 = process.env.PERMISSIONS_V2_ENFORCEMENT;
    try {
      process.env.PERMISSIONS_V2_ENFORCEMENT = "enabled";
      await expect(call(companyId, saleId, locationId)).rejects.toThrow();
    } finally {
      if (previousV2 === undefined) delete process.env.PERMISSIONS_V2_ENFORCEMENT;
      else process.env.PERMISSIONS_V2_ENFORCEMENT = previousV2;
    }

    await db
      .delete(userSecurityPermissions)
      .where(
        and(
          eq(userSecurityPermissions.userId, actorId),
          eq(userSecurityPermissions.companyId, companyId),
          eq(userSecurityPermissions.permission, "inventory.cost.view")
        )
      );
    await expect(call(companyId, saleId, locationId)).rejects.toThrow();
    await db
      .insert(userSecurityPermissions)
      .values({ userId: actorId, companyId, permission: "inventory.cost.view", grantedBy: approverId });

    await db.update(users).set({ active: false }).where(eq(users.id, actorId));
    await expect(call(companyId, saleId, locationId)).rejects.toThrow();
    await db.update(users).set({ active: true }).where(eq(users.id, actorId));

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
    await expect(call(companyId, saleId, locationId)).rejects.toThrow();
  });
});
