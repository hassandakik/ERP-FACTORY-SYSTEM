import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { sql } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import { db, pool, type DbTransaction } from "../../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../../lib/pinnedDbClient";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import {
  withPropertiesCutoverAuditScope,
  type AuditInput,
} from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import {
  withAuthorizedTestCutoverWriter,
  assertTestCutoverDatabase,
  testCutoverTarget,
} from "../propertiesTestCutoverAuthority";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { capturePropertiesConsolidationTx } from "../payment-core/propertiesCutoverPinnedReports";
import { EVENT, key, prior, prepare } from "./prepareCreditHandover";
import {
  assertClearingAndHistory,
  assertConsolidationPreserved,
  assertEffectiveCreditPairs,
  carryMappingCredit,
  recordHandoverReconciled,
  restoreOriginalChildCredits,
  type CarriedMapping,
} from "./creditHandoverApplySteps";

export const CREDIT_HANDOVER_CONFIRMATION = "REUSE ORIGINAL CREDIT ACCOUNTS ON TEST";

export async function previewPropertiesCreditHandover(input: AuditInput) {
  if (!testCutoverTarget()) throw new TradingImportError(403, "Isolated test credit handover is disabled");
  return withPropertiesCutoverAuditScope(input, (ids) =>
    db.transaction(
      async (tx) => {
        await tx.execute(sql`SELECT set_config('app.authorized_company_ids',${ids.join(",")},true)`);
        const actual = await tx.execute<{ db: string }>(sql`SELECT current_database() AS db`);
        assertTestCutoverDatabase(actual.rows[0]?.db ?? "");
        const existing = await prior(tx, input.propertiesCompanyId, input.erpCompanyId);
        return existing
          ? { committed: true as const, result: existing }
          : { committed: false as const, preview: await prepare(tx, input, ids, false) };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" }
    )
  );
}
type CommitInput = AuditInput & { expectedDigest: string; backupReference: string; confirmation: string };

async function apply(tx: DbTransaction, input: CommitInput, ids: number[], username: string, database: string) {
  const previous = await prior(tx, input.propertiesCompanyId, input.erpCompanyId);
  if (previous) {
    if ((previous.payload as { reviewDigest?: string }).reviewDigest !== input.expectedDigest)
      throw new Error("Credit handover already committed with different approval");
    return previous;
  }
  const { data: d, digest } = await prepare(tx, input, ids, true);
  if (digest !== input.expectedDigest || d.plan.held)
    throw new TradingImportError(409, "Credit balances or reviewed evidence changed; preview again");
  const before = await capturePropertiesConsolidationTx(tx, d.propertiesId, d.companyIds, d.asOf);
  const postedVoucherIds: number[] = [],
    rows: CarriedMapping[] = [];
  const carry = { tx, d, actor: { userId: input.userId, username }, postedVoucherIds };
  for (const m of d.mappings) rows.push(await carryMappingCredit(carry, m));
  await assertClearingAndHistory(tx, d, postedVoucherIds);
  await assertTransactionCompanyScope(tx, d.propertiesId);
  const payload = {
    version: 1,
    committed: true,
    database,
    productionActivationAuthorized: false,
    cutoverEventId: d.cutoverEventId,
    formerParentId: d.formerParentId,
    propertiesId: d.propertiesId,
    effectiveDate: d.asOf,
    reviewDigest: digest,
    rows,
    clearing: d.clearing,
    postedVoucherIds,
    signedTransferTotal: d.plan.signedTransferTotal,
    backupReference: input.backupReference.trim(),
    historyDigests: d.historyDigests,
  };
  const [event] = await tx
    .insert(intercompanyAuditEvents)
    .values({
      eventKey: key(d.propertiesId, d.formerParentId),
      eventType: EVENT,
      sourceCompanyId: d.propertiesId,
      actorUserId: input.userId,
      sourceReference: String(d.formerParentId),
      payload,
    })
    .returning();
  await restoreOriginalChildCredits(tx, rows);
  await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
  const after = await capturePropertiesConsolidationTx(tx, d.propertiesId, d.companyIds, d.asOf);
  assertConsolidationPreserved(before, after);
  assertEffectiveCreditPairs(after, rows);
  await recordHandoverReconciled(tx, d, { id: event.id, actorUserId: input.userId, before, after });
  return event;
}
export async function commitPropertiesCreditHandover(input: CommitInput) {
  if (
    !testCutoverTarget() ||
    !hasRolePermission(input.role, "system.developer") ||
    pinnedDbClient() ||
    input.confirmation !== CREDIT_HANDOVER_CONFIRMATION ||
    input.backupReference.trim().length < 8
  )
    throw new TradingImportError(403, "Verified isolated-test backup and explicit credit handover approval required");
  return withPropertiesCutoverAuditScope(input, async (ids) => {
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      await client.query("SET LOCAL lock_timeout='15s'");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('properties-parent-cutover'))");
      const result = await runWithPinnedDbClient(client, () =>
        db.transaction(async (tx) => {
          await tx.execute(sql`SELECT set_config('app.authorized_company_ids',${ids.join(",")},true)`);
          await assertTransactionCompanyScope(tx, input.propertiesCompanyId);
          return withAuthorizedTestCutoverWriter(
            tx,
            { userId: input.userId, username: "", role: input.role },
            (username, database) => apply(tx, input, ids, username, database)
          );
        })
      );
      const commit = await client.query("COMMIT");
      if (commit.command !== "COMMIT") throw new Error("Credit handover COMMIT not confirmed");
      committed = true;
      return { committed: true as const, result };
    } finally {
      if (!committed) {
        try {
          await client.query("ROLLBACK");
        } finally {
          client.release(true);
        }
      } else client.release();
    }
  });
}
