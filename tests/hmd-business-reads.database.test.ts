import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { Pool, type PoolClient } from "pg";
import { isolatedErpReads } from "../server/services/hmdConnector/isolatedErpReads";
import { selectedRules } from "../server/services/hmdConnector/isolatedRegistry";
import { allowBusinessRead } from "../server/services/hmdConnector/businessReadPolicy";
import pages from "../server/services/hmdConnector/business-reads.json";
import type { Intent } from "hmd-system-connector/security";

const actor = {
  employeeId: "operator",
  clientId: "test",
  familyId: "family",
  resource: "resource",
  authEpoch: "auth",
  enrollmentEpoch: "enroll",
};
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
let client: PoolClient;
beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["127.0.0.1", "localhost"].includes(url.hostname))
    throw Error("Local test only");
  client = await pool.connect();
});
afterAll(async () => {
  client?.release();
  await pool.end();
});
const layer = isolatedErpReads();
describe("Scoped business reads", () => {
  it.each(pages)("executes $name with exact permission and no cross-company fallback", async (b) => {
    const id = "phase5." + b.name,
      companyId = 2147483000;
    const grant = { employeeId: actor.employeeId, companyId, operations: [id] };
    const rule = selectedRules([grant]).get(id);
    const op = layer.tools.find((t) => t.operation.id === id)?.operation;
    if (!op || !rule) throw Error(id);
    expect(rule.permission).toBe(op.resource);
    expect(rule.action).toBe(op.action);
    const input = {
      limit: 10,
      offset: 0,
      filters: b.parent ? { [b.parent]: b.parent === "date" ? "2026-01-01" : 1 } : {},
    };
    const intent: Intent = {
      operationId: id,
      version: op.version,
      resource: op.resource,
      action: op.action,
      risk: "read",
      companyId,
      input,
      idempotencyKey: null,
    };
    const access = {
      companyId,
      employeeId: actor.employeeId,
      companyType: b.pageId.split(".")[0],
      grant,
      role: "Admin",
      viewOnly: false,
      locationId: null,
      hidden: [],
      can: () => true,
    };
    await client.query("begin");
    try {
      expect(await allowBusinessRead(client, access, intent)).toBe(true);
      const profile = { id: "fixture", name: "Limited", members: [1], grants: b.features };
      const member = { ...access, role: "Normal User", customType: profile };
      expect(await allowBusinessRead(client, { ...member, customType: { ...profile, grants: [] } }, intent)).toBe(
        false
      );
      expect(
        await allowBusinessRead(client, { ...member, customType: { ...profile, maskFinancialFields: true } }, intent)
      ).toBe(false);
      if (b.pageId.startsWith("factory.")) {
        expect(
          await allowBusinessRead(client, { ...member, customType: { ...profile, factoryPages: [] } }, intent)
        ).toBe(false);
      } else {
        expect(await allowBusinessRead(client, member, intent)).toBe(true);
        expect(await allowBusinessRead(client, { ...access, role: "View Only" }, intent)).toBe(b.action === "view");
      }
      const owner = { ...access, role: "Owner" };
      expect(await allowBusinessRead(client, owner, intent)).toBe(
        b.action === "view" &&
          ["factory.containers", "factory.loading", "factory.loading.scan", "factory.mixing"].includes(b.pageId)
      );
      expect(await allowBusinessRead(client, { ...owner, can: () => false }, intent)).toBe(false);
      expect(await allowBusinessRead(client, { ...owner, hidden: ["cost"] }, intent)).toBe(false);
      for (const changes of [
        { companyId: 2 },
        { companyType: "wrong" },
        { role: "POS" },
        { grant: { ...grant, operations: [] } },
        { grant: { ...grant, companyId: 2 } },
        { grant: { ...grant, employeeId: "someone-else" } },
        { can: () => false },
        { locationId: 1 },
      ])
        expect(await allowBusinessRead(client, { ...access, ...changes }, intent)).toBe(false);
      expect(() => op.parseInput({ ...input, filters: { ...input.filters, companyId: 1 } })).toThrow();
      expect(await op.execute(client, actor, intent)).toEqual({ companyId, hasMore: false, rows: [] });
    } finally {
      await client.query("rollback");
    }
  });
});

it("projects only active in-company product fields and rejects stale or revoked exports", async () => {
  const op = layer.tools.find((t) => t.name === "hmd_retail_products_export")?.operation;
  if (!op) throw Error("Missing products export");
  const companyId = 2147483001;
  const grant = { employeeId: actor.employeeId, companyId, operations: [op.id] };
  const access = {
    employeeId: actor.employeeId,
    companyId,
    companyType: "retail",
    role: "Admin",
    hidden: [],
    viewOnly: false,
    locationId: null,
    can: () => true,
    grant,
  };
  const intent: Intent = {
    operationId: op.id,
    version: op.version,
    resource: op.resource,
    action: "export",
    risk: "read",
    companyId,
    input: { limit: 1, offset: 0, filters: {} },
    idempotencyKey: null,
  };
  await client.query("begin");
  try {
    await client.query(
      "insert into companies(id,code,name,company_type) values ($1,'fixture-a','A','retail'),($2,'fixture-b','B','retail')",
      [companyId, companyId + 1]
    );
    await client.query(
      `insert into retail_products(company_id,code,name,active,description) values
 ($2,'foreign','Other company',true,'private'),($1,'inactive','Hidden',false,'private'),
 ($1,'A','Alpha',true,'private'),($1,'B','Beta',true,'private')`,
      [companyId, companyId + 1]
    );
    const raw = await op.execute(client, actor, intent);
    expect(await layer.project(client, access, intent, raw)).toEqual({
      companyId,
      hasMore: true,
      rows: [{ recordId: expect.any(String), data: { code: "A", name: "Alpha" } }],
    });
    for (const deny of ["view", "export"]) {
      await expect(
        layer.project(client, { ...access, can: (_resource: string, action: string) => action !== deny }, intent, raw)
      ).rejects.toThrow();
    }
    await client.query("update retail_products set active=false where company_id=$1 and code='A'", [companyId]);
    await expect(layer.project(client, access, intent, raw)).rejects.toThrow();
  } finally {
    await client.query("rollback");
  }
});
