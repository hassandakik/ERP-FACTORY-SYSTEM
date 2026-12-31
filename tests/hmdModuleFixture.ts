import { createHmdFactoryMutationBindings } from "../server/services/hmdConnector/factoryMutationBindings";
import { readFileSync } from "node:fs";
import { deviceEvidence } from "../server/services/hmdConnector/deviceEvidence";
import { pressingModules } from "../server/services/hmdConnector/modulePressing";
import { rentModules } from "../server/services/hmdConnector/moduleRent";
import { physicalModules } from "../server/services/hmdConnector/modulePhysical";
import { createHmdRetailStockCountBindings } from "../server/services/hmdConnector/retailStockCountBindings";
import { posModules } from "../server/services/hmdConnector/modulePos";
import { createHmdRetailSaleBindings } from "../server/services/hmdConnector/retailSaleBindings";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { expect } from "vitest";
import { createPhase9Factory, ERP_COMMIT } from "hmd-system-connector/factory";
import { createPhase10Remaining } from "hmd-system-connector/remaining";
import type { Json } from "hmd-system-connector/security";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import { isolatedDatabase } from "../server/services/hmdConnector/isolatedHost";
import { runWithPinnedDbClient } from "../server/lib/pinnedDbClient";
import { factoryModules } from "../server/services/hmdConnector/moduleFactory";
import { dispatchModules } from "../server/services/hmdConnector/moduleDispatch";
import { propertyModules } from "../server/services/hmdConnector/moduleProperties";
import { masterModules } from "../server/services/hmdConnector/moduleMasters";
import { retailModules } from "../server/services/hmdConnector/moduleRetail";
import { one } from "../server/services/hmdConnector/moduleSupport";
export const reason = "Synthetic module test",
  date = "2026-12-01";
export async function fixture(
  type: string,
  test: (
    db: PoolClient,
    c: number,
    actorId: string,
    call: (name: string, input: Json) => Promise<Record<string, Json>>,
    post: (name: string, input: Json) => Promise<void>
  ) => Promise<void>
) {
  const pool = new Pool({ connectionString: isolatedDatabase() });
  const db = await pool.connect();
  try {
    await db.query("begin");
    const actor = { employeeId: randomUUID() };
    const c = await insert(
      db,
      "insert into companies(name,code,company_type,base_currency) values('Synthetic',$1,$2,'USD')",
      [actor.employeeId, type]
    );
    await db.query("select set_config('app.current_company_id',$1,true)", [String(c)]);
    // Invoice journals are dated by the database's UTC day, and the connector refuses to post when that is not
    // also the company's day. A company on UTC keeps the two the same at any hour.
    await db.query("insert into company_settings(company_id,timezone) values($1,'UTC')", [c]);
    await db.query("insert into users(id,username,password) values($1::text,$1::text,'unused')", [actor.employeeId]);
    await db.query("insert into user_company_roles(company_id,user_id,role) values($1,$2,'Admin')", [
      c,
      actor.employeeId,
    ]);
    const { call, post } = await moduleCalls(db, c, actor.employeeId);
    await runWithPinnedDbClient(db, () => test(db, c, actor.employeeId, call, post));
  } finally {
    await db.query("rollback");
    db.release();
    await pool.end();
  }
}
export async function insert(db: PoolClient, sql: string, args: unknown[]) {
  return (await one<{ id: number }>(db, sql + " returning id", args)).id;
}
export async function accounts(db: PoolClient, c: number) {
  await db.query(
    "insert into gl_inventory_cutovers(company_id,effective_from,opening_plan) values($1,current_date,'{}')",
    [c]
  );
  for (const [code, type] of Object.entries({
    SALES: "Income",
    COGS: "Direct Expense",
    INVENTORY: "Asset",
    FACTORY_FINISHED_GOODS: "Asset",
    FACTORY_BALE_SALES_INCOME: "Income",
    FACTORY_PRODUCTION_BONUS_EXPENSE: "Indirect Expense",
  })) {
    await db.query("insert into ledger_accounts(company_id,code,name,account_type) values($1,$2::text,$2::text,$3)", [
      c,
      code,
      type,
    ]);
  }
  const cash = await insert(
    db,
    "insert into ledger_accounts(company_id,code,name,account_type) values($1,'CASH','Cash','Cash')",
    [c]
  );
  const locationId = await insert(db, "insert into locations(company_id,code,name) values($1,'L','Shop')", [c]);
  const today = (await one<{ day: string }>(db, "select current_date::text as day", [])).day;
  return { cash, locationId, today };
}
export async function moduleCalls(db: PoolClient, c: number, employeeId: string) {
  const base = {
    erpCommit: ERP_COMMIT,
    productionEnabled: false as const,
    environment: "isolated" as const,
    clock: { now: Date.now },
    crypto: createNodeSecurityCrypto(),
  };
  await db.query(
    readFileSync("node_modules/hmd-system-connector/schema/physical-evidence.sql", "utf8").replace(
      "CREATE TABLE",
      "CREATE TEMP TABLE"
    )
  );
  const physical = physicalModules(deviceEvidence);
  const tools = [
    ...createPhase9Factory({
      ...base,
      bindings: [
        ...createHmdFactoryMutationBindings({ erpCommit: ERP_COMMIT, physicalEvidence: deviceEvidence }),
        physical.scan,
        ...pressingModules,
        ...factoryModules,
        ...dispatchModules,
      ],
    }).tools,
    ...createPhase10Remaining({
      ...base,
      bindings: [
        physical.count,
        ...createHmdRetailStockCountBindings(base),
        ...rentModules,
        ...posModules,
        ...masterModules,
        ...propertyModules,
        ...retailModules,
        ...createHmdRetailSaleBindings(base),
      ],
    }).tools,
  ];
  const actor = {
    employeeId,
    authEpoch: "test",
    enrollmentEpoch: "test",
    clientId: "test",
    familyId: "test",
    resource: "test",
  };
  const call = async (name: string, input: Json) => {
    const op = tools.find((t) => t.operation.id.endsWith("." + name))?.operation;
    if (!op) throw Error("Missing module operation " + name);
    return (await op.execute(db, actor, {
      companyId: c,
      operationId: op.id,
      action: op.action,
      version: op.version,
      resource: op.resource,
      risk: op.risk,
      input: op.parseInput(input),
      idempotencyKey: op.risk === "read" ? null : randomUUID(),
    })) as Record<string, Json>;
  };
  async function post(name: string, input: Json) {
    const preview = await call(name + ".preview", input);
    expect(preview.status).toBe("ready");
    expect((await call(name + ".post", { previewId: preview.previewId, plan: preview.plan })).receiptId).toBeTruthy();
  }

  return { call, post };
}
