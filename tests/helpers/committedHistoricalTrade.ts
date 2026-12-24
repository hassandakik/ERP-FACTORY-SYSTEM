/**
 * A container bought by an ERP company before Properties took over purchasing,
 * converted to a linked trade and recorded as a committed conversion on this
 * database, so its receipt, payments and sale may go through the real routes.
 */
import bcrypt from "bcryptjs";
import type { PoolClient } from "pg";
import request from "supertest";
import { expect, vi } from "vitest";
import { db } from "../../server/db";
import { TEST_CUTOVER_ENABLE } from "../../server/services/intercompany/propertiesTestCutoverAuthority";
import type { ReceiveIntercompanyTradeInput } from "../../server/services/intercompany/loadReceivableLinkedTrade";
import { receiveLinkedTrade } from "../../server/services/intercompany/receipt";
import { convertHistoricalOtw, seedHistoricalOtw, type HistoricalOtwMode } from "./historicalOtwRehearsal/context";
import { rowInserter } from "./insertRow";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./intercompanyTradeFixture";
import { rolledBackApp } from "./rolledBackFactoryApp";

/** Names this database as the separate test target of a permanent transfer. */
export async function stubTestCutover(w: IntercompanyTradeWorld) {
  const [{ name }] = await w.q<{ name: string }>("SELECT current_database() AS name");
  vi.stubEnv("PROPERTIES_PRODUCTION_OTW_ENABLE", undefined);
  vi.stubEnv("PROPERTIES_TEST_CUTOVER_ENABLE", TEST_CUTOVER_ENABLE);
  vi.stubEnv("PROPERTIES_TEST_CUTOVER_DATABASE", name);
  vi.stubEnv("PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE", `${name}_original`);
  return name;
}

/** Signs the world's owner in through the real app and selects a company. */
export async function signInOwner(w: IntercompanyTradeWorld, companyId: number) {
  const pass = "linked-trade-test-pass";
  await w.q("UPDATE users SET password=$1 WHERE id=$2", [await bcrypt.hash(pass, 4), w.userId]);
  const [{ username }] = await w.q<{ username: string }>("SELECT username FROM users WHERE id=$1", [w.userId]);
  const agent = request.agent(await rolledBackApp());
  const ip = `10.78.${w.sourceCompanyId % 250}.${1 + (w.destinationCompanyId % 250)}`;
  const login = await agent.post("/api/auth/login").set("X-Forwarded-For", ip).send({ username, password: pass });
  expect(login.status, login.text).toBe(200);
  const switchTo = async (id: number) => {
    const selected = await agent.post("/api/auth/set-company").send({ companyId: id });
    expect(selected.status, selected.text).toBe(200);
  };
  await switchTo(companyId);
  return { agent, switchTo };
}

export async function committedHistoricalTrade(client: PoolClient, mode: HistoricalOtwMode) {
  const w = await createIntercompanyTradeWorld(client);
  const insert = rowInserter(w.one);
  const seed = await seedHistoricalOtw(w, mode);
  const { trade, link } = await db.transaction((tx) => convertHistoricalOtw(tx, seed));
  const database = await stubTestCutover(w);
  // The conversion's own deferred checks first; enrollment then turns on the purchasing guard.
  await w.q("SET CONSTRAINTS ALL IMMEDIATE");
  await w.q("SET CONSTRAINTS ALL DEFERRED");
  await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [seed.properties, seed.erp]);
  await w.q(
    "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [String(seed.properties)]
  );
  await w.q(
    `INSERT INTO company_settings(company_id,parent_credit_account_id) VALUES($1,$2)
     ON CONFLICT(company_id) DO UPDATE SET parent_credit_account_id=excluded.parent_credit_account_id`,
    [seed.erp, w.accounts.destinationPayableAccountId]
  );
  await w.q(
    `INSERT INTO properties_purchasing_enrollments (erp_company_id, properties_company_id, relationship_id,
       new_child_credit_account_id, new_parent_receivable_account_id, cutover_digest, effective_date)
     VALUES ($1,$2,$3,$4,$5,$6,'2026-06-02')`,
    [
      seed.erp,
      seed.properties,
      w.relationshipId,
      w.accounts.destinationPayableAccountId,
      w.accounts.sourceReceivableAccountId,
      "a".repeat(64),
    ]
  );
  const [row] = await w.q<{ containerId: number; destinationPoId: number; sourcePoId: number; digest: string }>(
    `SELECT t.physical_container_id AS "containerId", t.destination_po_id AS "destinationPoId",
            t.original_supplier_po_id AS "sourcePoId", b.file_sha256 AS digest
       FROM intercompany_trades t
       JOIN intercompany_import_batch_containers c ON c.trade_id=t.id
       JOIN intercompany_import_batches b ON b.id=c.batch_id WHERE t.id=$1`,
    [trade.tradeId]
  );
  await insert("intercompany_audit_events", {
    event_key: `test-cutover-committed:${w.tag}`,
    event_type: "properties-isolated-test-cutover-committed",
    relationship_id: w.relationshipId,
    source_company_id: seed.properties,
    payload: JSON.stringify({
      committed: true,
      database,
      productionActivationAuthorized: false,
      otwSummary: {
        containers: [
          {
            tradeId: trade.tradeId,
            containerId: row.containerId,
            destinationPoId: row.destinationPoId,
            sourcePoId: row.sourcePoId,
            manifestDigest: row.digest,
          },
        ],
      },
    }),
  });
  const version = async () =>
    Number(
      (await w.q<{ version: number }>("SELECT version FROM intercompany_trades WHERE id=$1", [trade.tradeId]))[0]
        .version
    );
  const receive = async (
    localCharges: ReceiveIntercompanyTradeInput["localCharges"] = undefined,
    extra: Partial<Pick<ReceiveIntercompanyTradeInput, "postingDate" | "allowStockVariance">> = {}
  ) =>
    receiveLinkedTrade(
      {
        tradeId: trade.tradeId,
        expectedVersion: await version(),
        requestKey: `${w.tag}-receipt`,
        postingDate: "2026-06-20",
        locationId: seed.locationId,
        inventoryAccountId: seed.inventoryAccountId,
        arrivalEvidence: "Gate pass 4411 signed",
        reason: "Container arrived",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
        ...(localCharges ? { localCharges } : {}),
        ...extra,
      },
      w.identity(seed.erp)
    );
  return { w, insert, seed, tradeId: trade.tradeId, containerId: row.containerId, link, version, receive };
}
