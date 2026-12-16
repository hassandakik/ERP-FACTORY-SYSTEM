import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdRetailStockCountBindings } from "../server/services/hmdConnector/retailStockCountBindings";
import { loadRetailStockCountSession } from "../server/services/retail/retail-stock-count/retailStockCount";
import {
  accessPolicyVersions,
  accessRoleRules,
  accessRoleTemplates,
  companies,
  locations,
  retailProductVariants,
  retailProducts,
  retailStockCountEvents,
  retailStockCountLines,
  retailStockCountSessions,
  roleFeaturePermissions,
  userCompanyRoles,
  users,
} from "../shared/schema";
import { createPhase10Remaining, ERP_COMMIT } from "../../hmd-system-connector/src/remaining/index.mjs";
import { buildMcpRegistry } from "../../hmd-system-connector/src/mcp/registry.mjs";
import { createNodeSecurityCrypto } from "../../hmd-system-connector/src/security/node-crypto.mjs";
import type { Intent, Json } from "../../hmd-system-connector/src/security/index.mjs";
import { createOperationService } from "../../hmd-system-connector/src/security/operations.mjs";
import { createPostgresSecurityStore } from "../../hmd-system-connector/src/security/postgres-store.mjs";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-count-actor-${suffix}`;
const approverId = `hmd-count-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let locationId = 0;
let restrictedLocationId = 0;
let otherLocationId = 0;
let sessionId = 0;
let restrictedSessionId = 0;
let foreignSessionId = 0;
let incompleteSessionId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "count-auth-1",
  enrollmentEpoch: "count-enrollment-1",
  clientId: "hmd-count-client",
  familyId: "hmd-count-family",
  resource: "https://hmd-test.invalid/mcp",
});

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD Retail stock-count tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");

  const companyRows = await db
    .insert(companies)
    .values([
      {
        code: `HMD-COUNT-${suffix}`,
        name: `HMD count synthetic ${suffix}`,
        companyType: "retail",
        baseCurrency: "USD",
      },
      {
        code: `HMD-COUNT-OTHER-${suffix}`,
        name: `HMD count other ${suffix}`,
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
      { companyId, code: `COUNT-${suffix}`, name: "HMD count assigned" },
      { companyId, code: `COUNT-RESTRICTED-${suffix}`, name: "HMD count restricted" },
      { companyId: otherCompanyId, code: `COUNT-OTHER-${suffix}`, name: "HMD count foreign" },
    ])
    .returning({ id: locations.id });
  locationId = locationRows[0].id;
  restrictedLocationId = locationRows[1].id;
  otherLocationId = locationRows[2].id;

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

  const productRows = await db
    .insert(retailProducts)
    .values([
      { companyId, code: `COUNT-PRODUCT-${suffix}`, name: "HMD synthetic count product" },
      { companyId: otherCompanyId, code: `COUNT-OTHER-PRODUCT-${suffix}`, name: "HMD other count product" },
    ])
    .returning({ id: retailProducts.id });
  const variantRows = await db
    .insert(retailProductVariants)
    .values([
      {
        companyId,
        productId: productRows[0].id,
        color: "Black",
        size: "M",
        barcode: `COUNT-A-${suffix}`,
        sku: `COUNT-A-${suffix}`,
        cost: "4.000000",
        sellingPrice: "7.000000",
      },
      {
        companyId,
        productId: productRows[0].id,
        color: "Blue",
        size: "L",
        barcode: `COUNT-B-${suffix}`,
        sku: `COUNT-B-${suffix}`,
        cost: "5.000000",
        sellingPrice: "9.000000",
      },
      {
        companyId: otherCompanyId,
        productId: productRows[1].id,
        color: "Red",
        size: "S",
        barcode: `COUNT-OTHER-${suffix}`,
        sku: `COUNT-OTHER-${suffix}`,
        cost: "6.000000",
        sellingPrice: "11.000000",
      },
    ])
    .returning({ id: retailProductVariants.id });

  const sessions = await db
    .insert(retailStockCountSessions)
    .values([
      {
        companyId,
        locationId,
        code: `SC-HMD-${suffix}`,
        status: "review",
        createdBy: actorId,
        lineCount: 2,
        countedLineCount: 2,
        uncountedLineCount: 0,
        expectedQuantityTotal: "12",
        countedQuantityTotal: "11",
      },
      {
        companyId,
        locationId: restrictedLocationId,
        code: `SC-HMD-RESTRICTED-${suffix}`,
        status: "finalized",
        createdBy: actorId,
        lineCount: 1,
        countedLineCount: 1,
        uncountedLineCount: 0,
        expectedQuantityTotal: "1",
        countedQuantityTotal: "1",
      },
      {
        companyId: otherCompanyId,
        locationId: otherLocationId,
        code: `SC-HMD-FOREIGN-${suffix}`,
        status: "finalized",
        createdBy: actorId,
        lineCount: 1,
        countedLineCount: 1,
        uncountedLineCount: 0,
        expectedQuantityTotal: "99",
        countedQuantityTotal: "98",
      },
      {
        companyId,
        locationId,
        code: `SC-HMD-INCOMPLETE-${suffix}`,
        status: "counting",
        createdBy: actorId,
        lineCount: 1,
        countedLineCount: 0,
        uncountedLineCount: 1,
        expectedQuantityTotal: "3",
        countedQuantityTotal: "0",
      },
    ])
    .returning({ id: retailStockCountSessions.id });
  [sessionId, restrictedSessionId, foreignSessionId, incompleteSessionId] = sessions.map((row) => row.id);

  await db.insert(retailStockCountLines).values([
    {
      companyId,
      sessionId,
      variantId: variantRows[0].id,
      expectedQuantity: "5",
      countedQuantity: "4",
      status: "variance",
    },
    {
      companyId,
      sessionId,
      variantId: variantRows[1].id,
      expectedQuantity: "7",
      countedQuantity: "7",
      status: "counted",
    },
    {
      companyId,
      sessionId: restrictedSessionId,
      variantId: variantRows[0].id,
      expectedQuantity: "1",
      countedQuantity: "1",
      status: "counted",
    },
    {
      companyId: otherCompanyId,
      sessionId: foreignSessionId,
      variantId: variantRows[2].id,
      expectedQuantity: "99",
      countedQuantity: "98",
      status: "variance",
    },
    {
      companyId,
      sessionId: incompleteSessionId,
      variantId: variantRows[0].id,
      expectedQuantity: "3",
      countedQuantity: null,
      status: "uncounted",
    },
  ]);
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
    bindings: createHmdRetailStockCountBindings({ erpCommit: ERP_COMMIT }),
    clock: { now: () => Date.now() },
    crypto,
  });
  const registry = buildMcpRegistry(layer.tools, "0.31.0");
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
        if (token !== "hmd-count-token") throw new Error("denied");
        return actor;
      },
      validateActor: async () => actor,
    },
    run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
    ttl: { approvalMs: 900_000 },
    allowSelfApproval: false,
  });
  return (targetCompanyId: number, targetSessionId: number, targetLocationId: number) =>
    registry.call(service, "hmd-count-token", "hmd_remaining_stock_count", {
      companyId: targetCompanyId,
      input: { sessionId: targetSessionId, locationId: targetLocationId },
    });
}

async function businessState() {
  const [sessions, lines, events] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(retailStockCountSessions),
    db.select({ count: sql<number>`count(*)::int` }).from(retailStockCountLines),
    db.select({ count: sql<number>`count(*)::int` }).from(retailStockCountEvents),
  ]);
  return { sessions: sessions[0].count, lines: lines[0].count, events: events[0].count };
}

describe("HMD connector canonical Retail stock-count read", () => {
  it("returns one complete location-scoped session through the public registry with canonical parity", async () => {
    const call = mount();
    const before = await businessState();
    const first = (await call(companyId, sessionId, locationId)).data as any;
    const second = (await call(companyId, sessionId, locationId)).data as any;
    const canonical = await loadRetailStockCountSession(companyId, sessionId);

    expect(first).toEqual(second);
    expect(first).toEqual({
      companyId,
      revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      sessionId,
      locationId,
      status: "review",
      lines: canonical!.lines.map((line) => ({
        lineId: line.id,
        variantId: line.variantId,
        expectedQuantity: Number(line.expectedQuantity).toFixed(3),
        countedQuantity: Number(line.countedQuantity).toFixed(3),
      })),
    });
    expect(await businessState()).toEqual(before);
  });

  it("fails closed across company, location, incomplete-session, membership and named-permission boundaries", async () => {
    const call = mount();
    await expect(call(otherCompanyId, foreignSessionId, otherLocationId)).rejects.toThrow();
    await expect(call(companyId, restrictedSessionId, restrictedLocationId)).rejects.toThrow();
    await expect(call(companyId, sessionId, restrictedLocationId)).rejects.toThrow();
    await expect(call(companyId, incompleteSessionId, locationId)).rejects.toThrow(/complete|review|finalized/i);

    const [roleTemplate] = await db
      .insert(accessRoleTemplates)
      .values({ companyId, roleKey: "Normal User", displayName: "Normal User" })
      .returning({ id: accessRoleTemplates.id });
    await db.insert(accessRoleRules).values({
      companyId,
      roleId: roleTemplate.id,
      resourceKey: "retail.stock_items",
      actionKey: "view",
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
      await expect(call(companyId, sessionId, locationId)).rejects.toThrow();
    } finally {
      if (previousV2 === undefined) delete process.env.PERMISSIONS_V2_ENFORCEMENT;
      else process.env.PERMISSIONS_V2_ENFORCEMENT = previousV2;
    }

    await db
      .update(users)
      .set({ active: false })
      .where(eq(users.id, actorId));
    await expect(call(companyId, sessionId, locationId)).rejects.toThrow();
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
    await expect(call(companyId, sessionId, locationId)).rejects.toThrow();
  });
});
