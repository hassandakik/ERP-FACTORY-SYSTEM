import { randomBytes } from "node:crypto";
import { connectorTransaction } from "../../server/services/hmdConnector/connectorTransaction";
import { Pool } from "pg";
import { afterAll, beforeAll } from "vitest";

import { createHmdLinkedReceiptReversalServices } from "../../server/services/hmdConnector/linkedReceiptReversalBindings";
import { rehearseHistoricalLinkedReceiptTx } from "../../server/services/intercompany/receipt";
import { createIntercompanyTradeWorld } from "./intercompanyTradeFixture";
import { convertHistoricalOtw, initialRehearsalState, seedHistoricalOtw } from "./historicalOtwRehearsal/context";
import { buildHistoricalReceipt } from "./historicalOtwRehearsal/linkedReceipt";
import { createPhase7Inventory, ERP_COMMIT } from "hmd-system-connector/inventory";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

type Fixture = Awaited<ReturnType<typeof seedFixture>>;
const suffix = randomBytes(4).toString("hex");
let pool: Pool;
let databaseName = "";
const previous = {
  enable: process.env.PROPERTIES_TEST_CUTOVER_ENABLE,
  database: process.env.PROPERTIES_TEST_CUTOVER_DATABASE,
  source: process.env.PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE,
  production: process.env.PROPERTIES_PRODUCTION_OTW_ENABLE,
};

async function seedFixture(marker: string, periodic = false) {
  const client = await pool.connect();
  await client.query("BEGIN");
  try {
    const w = await createIntercompanyTradeWorld(client);
    const approverId = await w.otherUser([
      [w.sourceCompanyId, "Owner"],
      [w.destinationCompanyId, "Owner"],
    ]);
    const seed = await seedHistoricalOtw(w, periodic ? "periodic-supplier" : "direct-git");
    const database = connectorTransaction(client);
    const converted = await convertHistoricalOtw(database, seed);
    const ctx = { ...seed, ...converted, tx: database };
    const state = await initialRehearsalState(ctx);
    // Flush the pre-enrollment historical conversion checks before enabling
    // the enrollment guard, then retain normal deferred business checks for
    // the receipt written later in this same setup transaction.
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    await client.query("SET CONSTRAINTS ALL DEFERRED");
    await client.query("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [
      w.sourceCompanyId,
      w.destinationCompanyId,
    ]);
    await client.query(
      "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      [String(w.sourceCompanyId)]
    );
    await client.query(
      "INSERT INTO company_settings(company_id,parent_credit_account_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET parent_credit_account_id=excluded.parent_credit_account_id",
      [w.destinationCompanyId, w.accounts.destinationPayableAccountId]
    );
    await client.query(
      `INSERT INTO properties_purchasing_enrollments
       (erp_company_id,properties_company_id,relationship_id,new_child_credit_account_id,
        new_parent_receivable_account_id,cutover_digest,effective_date)
       VALUES($1,$2,$3,$4,$5,$6,'2026-06-02')`,
      [
        w.destinationCompanyId,
        w.sourceCompanyId,
        w.relationshipId,
        w.accounts.destinationPayableAccountId,
        w.accounts.sourceReceivableAccountId,
        converted.baseline.digest,
      ]
    );
    await client.query(
      `INSERT INTO intercompany_audit_events
       (event_key,relationship_id,source_company_id,actor_user_id,source_reference,event_type,payload)
       VALUES($1,$2,$3,$4,$5,'properties-isolated-test-cutover-committed',$6::jsonb)`,
      [
        `${w.tag}-${marker}-committed`,
        w.relationshipId,
        w.sourceCompanyId,
        w.userId,
        w.tag,
        JSON.stringify({
          committed: true,
          database: databaseName,
          productionActivationAuthorized: false,
          otwSummary: {
            containers: [
              {
                tradeId: converted.trade.tradeId,
                containerId: seed.containerId,
                destinationPoId: seed.poId,
                sourcePoId: state.verifiedTrade.originalSupplierPoId,
                manifestDigest: converted.trade.manifestDigest,
              },
            ],
          },
        }),
      ]
    );
    await client.query("SELECT set_config('app.current_company_id',$1,true)", [String(w.destinationCompanyId)]);
    await client.query("SELECT set_config('app.authorized_company_ids',$1,true)", [
      [w.sourceCompanyId, w.destinationCompanyId].sort((a, b) => a - b).join(","),
    ]);
    const prepared = await buildHistoricalReceipt(ctx, state, periodic ? "local-receive" : "receive");
    const posted = await rehearseHistoricalLinkedReceiptTx(
      database,
      prepared.receiptInput,
      prepared.receiver,
      state.verifiedTrade
    );
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    const current = await client.query(
      `SELECT t.version,r.receipt_voucher_id,r.location_id,r.landed_cost::text,r.id AS receipt_id
       FROM intercompany_trades t JOIN intercompany_destination_receipts r ON r.trade_id=t.id
       WHERE t.id=$1`,
      [converted.trade.tradeId]
    );
    await client.query("COMMIT");
    return {
      marker,
      sourceCompanyId: w.sourceCompanyId,
      destinationCompanyId: w.destinationCompanyId,
      userId: w.userId,
      approverId,
      tradeId: converted.trade.tradeId,
      relationshipId: w.relationshipId,
      receiptId: Number(current.rows[0].receipt_id),
      receiptVoucherId: Number(current.rows[0].receipt_voucher_id),
      locationId: Number(current.rows[0].location_id),
      landedCost: current.rows[0].landed_cost,
      tradeVersion: Number(current.rows[0].version),
      posted,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function runtime(fixture: Fixture) {
  const crypto = createNodeSecurityCrypto();
  const actor = Object.freeze({
    employeeId: fixture.userId,
    authEpoch: `reverse-auth-${fixture.marker}`,
    enrollmentEpoch: `reverse-enrollment-${fixture.marker}`,
    clientId: "hmd-linked-reversal-client",
    familyId: "hmd-linked-reversal-family",
    resource: "https://hmd-linked-reversal.invalid/mcp",
  });
  const approver = Object.freeze({ ...actor, employeeId: fixture.approverId, authEpoch: `approver-${fixture.marker}` });
  const layer = createPhase7Inventory({
    environment: "isolated",
    productionEnabled: false,
    erpCommit: ERP_COMMIT,
    bindings: [],
    linkedReceiptReversalReviewId: `erp-linked-receipt-reversal-${ERP_COMMIT.slice(0, 12)}`,
    linkedReceiptReversalServices: createHmdLinkedReceiptReversalServices({ erpCommit: ERP_COMMIT }),
    clock: { now: () => Date.now() },
    crypto,
  });
  const registry = buildMcpRegistry(layer.tools, "0.28.0");
  const store = createPostgresSecurityStore(pool);
  const service = createOperationService({
    clock: { now: () => Date.now() },
    crypto,
    registry: new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation])),
    policy: {
      allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
        current.employeeId === fixture.userId &&
        intent.companyId === fixture.sourceCompanyId &&
        layer.checkApprovalIntent(current, intent),
      projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
        layer.checkProjection(intent, value, value as Json),
      allowApproval: async (context: unknown, employeeId: string, _requester: typeof actor, intent: Intent) => {
        if (employeeId !== fixture.approverId || intent.companyId !== fixture.sourceCompanyId) return false;
        const result = await (context as Pick<import("pg").PoolClient, "query">).query(
          `SELECT u.active,r.company_id,r.role FROM users u JOIN user_company_roles r ON r.user_id=u.id
           WHERE u.id=$1 AND r.company_id=ANY($2::int[])`,
          [employeeId, [fixture.sourceCompanyId, fixture.destinationCompanyId]]
        );
        return (
          result.rows.length === 2 &&
          result.rows.every(
            (row: { active: boolean; role: string }) =>
              row.active === true && ["Owner", "Developer", "Administrator", "Admin"].includes(row.role)
          )
        );
      },
    },
    identityService: {
      assertEnabled: async () => undefined,
      verifyBrowser: async () => approver,
      active: async (_tx: unknown, employeeId: string) => (employeeId === fixture.approverId ? approver : actor),
    },
    oauth: {
      authenticate: async (_tx: unknown, token: string) => {
        if (token !== `token-${fixture.marker}`) throw new Error("denied");
        return actor;
      },
      validateActor: async () => actor,
    },
    run: (_name: string, work: (context: unknown) => Promise<unknown>) => store.transaction(work),
    ttl: { approvalMs: 900_000 },
    allowSelfApproval: false,
  });
  const request = (requestKey: string) => ({
    tradeId: fixture.tradeId,
    expectedVersion: fixture.tradeVersion,
    receiptId: fixture.receiptId,
    requestKey,
    postingDate: "2026-06-20",
    reason: `Permanently reverse pristine synthetic receipt ${fixture.marker}`,
    confirmPermanentReversal: true,
    confirmNoSupplierOrIntercompanyPaymentReversed: true,
  });
  const preview = (input: ReturnType<typeof request>, companyId = fixture.sourceCompanyId) =>
    registry
      .call(service, `token-${fixture.marker}`, "hmd_linked_receipt_reversal_preview", { companyId, input })
      .then((result) => result.data);
  const prepare = (view: { previewId: string; plan: { request: { requestKey: string } } }) =>
    registry.call(service, `token-${fixture.marker}`, "hmd_linked_receipt_reversal_post_prepare", {
      companyId: fixture.sourceCompanyId,
      input: { previewId: view.previewId, plan: view.plan },
      idempotencyKey: view.plan.request.requestKey,
    });
  const approve = async (pending: { approvalId: string }) => {
    const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
    await service.decideApproval(
      { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
      "verified-browser-proof"
    );
  };
  const execute = (
    view: { previewId: string; plan: { request: { requestKey: string } } },
    pending: { approvalId: string }
  ) =>
    registry.call(service, `token-${fixture.marker}`, "hmd_linked_receipt_reversal_post_execute", {
      companyId: fixture.sourceCompanyId,
      input: { previewId: view.previewId, plan: view.plan },
      idempotencyKey: view.plan.request.requestKey,
      approvalId: pending.approvalId,
    });
  return { request, preview, prepare, approve, execute };
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname))
    throw new Error("HMD linked receipt reversal tests require an isolated localhost database");
  pool = new Pool({ connectionString: url.toString(), max: 20 });
  databaseName = String((await pool.query("SELECT current_database() AS name")).rows[0].name);
  process.env.PROPERTIES_TEST_CUTOVER_ENABLE = "COMMIT_ISOLATED_TEST_ONLY";
  process.env.PROPERTIES_TEST_CUTOVER_DATABASE = databaseName;
  process.env.PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE = "unconnected_production_placeholder";
  delete process.env.PROPERTIES_PRODUCTION_OTW_ENABLE;
  await pool.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
});

afterAll(async () => {
  if (pool) {
    await pool.query("DROP TRIGGER IF EXISTS hmd_force_linked_reversal_failure ON intercompany_audit_events");
    await pool.query("DROP FUNCTION IF EXISTS hmd_force_linked_reversal_failure() CASCADE");
    await pool.end();
  }
  if (previous.enable === undefined) delete process.env.PROPERTIES_TEST_CUTOVER_ENABLE;
  else process.env.PROPERTIES_TEST_CUTOVER_ENABLE = previous.enable;
  if (previous.database === undefined) delete process.env.PROPERTIES_TEST_CUTOVER_DATABASE;
  else process.env.PROPERTIES_TEST_CUTOVER_DATABASE = previous.database;
  if (previous.source === undefined) delete process.env.PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE;
  else process.env.PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE = previous.source;
  if (previous.production === undefined) delete process.env.PROPERTIES_PRODUCTION_OTW_ENABLE;
  else process.env.PROPERTIES_PRODUCTION_OTW_ENABLE = previous.production;
});

export { runtime, seedFixture, pool, suffix };
