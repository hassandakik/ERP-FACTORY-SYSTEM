import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, inArray, sql } from "drizzle-orm";
import { companySettings, intercompanyAccountLinks, intercompanyAuditEvents } from "@shared/schema";
import { db, pool, type DbTransaction } from "../../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../../lib/pinnedDbClient";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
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
import { auditDigest, exactAmount } from "../payment-core/cutoverAuditCore";
import { capturePropertiesConsolidationTx } from "../payment-core/propertiesCutoverPinnedReports";
import { signedPair } from "../payment-core/tradeRevisionMath";
import { defined } from "@shared/defined";
import { EVENT, key, type Mapping, prior, historyOf, prepare } from "./prepareCreditHandover";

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
    rows: Array<Mapping & { carryBalance: string; postedVoucherIds: number[]; effectiveLinkId: number }> = [];
  const check = async (companyId: number, accountId: number, expected: string) => {
    await assertTransactionCompanyScope(tx, companyId);
    const b = await getPartyBalance(tx, { companyId, kind: "ledger", id: accountId });
    if (!b || !exactAmount(b.closing).eq(expected) || !exactAmount(b.historicalBaseClosing).eq(expected))
      throw new Error(`Credit handover balance mismatch: ${accountId}`);
  };
  for (const m of d.mappings) {
    const row = defined(
      d.plan.rows.find((r) => r.companyId === m.companyId),
      `handover plan row ${m.companyId}`
    );
    const amount = exactAmount(row.carryBalance),
      posted: number[] = [];
    const post = async (companyId: number, type: string, lines: ReturnType<typeof signedPair>) => {
      await assertTransactionCompanyScope(tx, companyId);
      const v = await postErpVoucherTx(tx, {
        companyId,
        voucherType: "Journal",
        voucherDate: d.asOf,
        currency: "USD",
        sourceModule: "INTERCOMPANY_CONTAINER",
        source: { type, id: m.companyId },
        description: "Properties parent credit handover — " + m.name + " / original account #" + m.formerReceivableId,
        actor: { userId: input.userId, username, reason: "Approved original parent credit handover" },
        lines,
      });
      if (v.replayed) throw new Error("Credit handover voucher already exists");
      posted.push(v.voucher.id);
      postedVoucherIds.push(v.voucher.id);
    };
    if (!amount.isZero()) {
      await post(
        d.formerParentId,
        "properties-parent-credit-out",
        signedPair(
          { ledgerAccountId: d.clearing.formerId },
          { ledgerAccountId: m.formerReceivableId },
          amount,
          "Release original receivable"
        )
      );
      await post(
        d.propertiesId,
        "properties-parent-credit-in",
        signedPair(
          { ledgerAccountId: m.propertiesReceivableId },
          { ledgerAccountId: d.clearing.propertiesId },
          amount,
          "Carry original receivable to Properties"
        )
      );
    }
    await check(d.formerParentId, m.formerReceivableId, "0.00");
    await check(d.propertiesId, m.propertiesReceivableId, row.carryBalance);
    await check(m.companyId, m.originalChildAccountId, amount.negated().toFixed(2));
    await check(m.companyId, m.unusedChildAccountId, "0.00");
    await assertTransactionCompanyScope(tx, d.propertiesId);
    await tx
      .update(intercompanyAccountLinks)
      .set({ active: false })
      .where(inArray(intercompanyAccountLinks.id, m.retiredLinkIds));
    const [link] = await tx
      .insert(intercompanyAccountLinks)
      .values({
        sourceCompanyId: d.propertiesId,
        sourceLedgerAccountId: m.propertiesReceivableId,
        destCompanyId: m.companyId,
        destLedgerAccountId: m.originalChildAccountId,
        active: true,
        label: "Properties original credit continuity",
      })
      .returning();
    if (!link) throw new Error("Effective credit link was not created");
    rows.push({ ...m, carryBalance: row.carryBalance, postedVoucherIds: posted, effectiveLinkId: link.id });
  }
  const total = exactAmount(d.plan.signedTransferTotal);
  await check(d.formerParentId, d.clearing.formerId, exactAmount(d.clearing.formerBalance).plus(total).toFixed(2));
  await check(
    d.propertiesId,
    d.clearing.propertiesId,
    exactAmount(d.clearing.propertiesBalance).minus(total).toFixed(2)
  );
  for (const h of d.historyDigests) {
    await assertTransactionCompanyScope(tx, h.companyId);
    if (auditDigest(await historyOf(tx, h.companyId, h.accountId, postedVoucherIds)) !== h.digest)
      throw new Error(`Original statement history changed: ${h.accountId}`);
  }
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
  for (const m of rows) {
    await assertTransactionCompanyScope(tx, m.companyId);
    const [updated] = await tx
      .update(companySettings)
      .set({ parentCreditAccountId: m.originalChildAccountId, updatedAt: new Date() })
      .where(
        and(
          eq(companySettings.companyId, m.companyId),
          eq(companySettings.parentCreditAccountId, m.unusedChildAccountId)
        )
      )
      .returning();
    if (!updated) throw new Error("Child credit setting changed before handover");
  }
  await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
  const after = await capturePropertiesConsolidationTx(tx, d.propertiesId, d.companyIds, d.asOf);
  for (const k of [
    "grossUnbalancedUsd",
    "adjustedUnbalancedUsd",
    "equityUsd",
    "periodResultBeforeInternalSalesEliminationUsd",
  ] as const)
    if (!exactAmount(before.totals[k]).eq(after.totals[k]))
      throw new Error(`Consolidated ${k} changed during credit handover`);
  if (
    !exactAmount(before.totals.assetsUsd)
      .minus(before.totals.liabilitiesUsd)
      .eq(exactAmount(after.totals.assetsUsd).minus(after.totals.liabilitiesUsd)) ||
    !before.certification.historicalFxResolved ||
    !after.certification.historicalFxResolved ||
    before.certification.unknownBalanceRows !== after.certification.unknownBalanceRows ||
    !exactAmount(before.certification.unknownAmountUsd).eq(after.certification.unknownAmountUsd)
  )
    throw new Error("Consolidated net assets or financial readiness changed");
  for (const m of rows) {
    const expected = [
      [m.newPairId, "new-credit", exactAmount(m.carryBalance).abs().toFixed(2)],
      [m.legacyPairId, "retired-credit", "0.00"],
    ] as const;
    for (const [id, kind, balance] of expected) {
      const pair = after.pairs.find((x) => x.exactPairKey === "properties-cutover:" + id);
      if (
        !pair ||
        pair.exactPairKind !== kind ||
        pair.status !== "matched" ||
        pair.reason !== null ||
        !exactAmount(pair.differenceUsd).isZero() ||
        !exactAmount(pair.appliedUsd).eq(balance)
      )
        throw new Error(`Independent effective credit pair did not reconcile: ${id}`);
    }
  }
  await assertTransactionCompanyScope(tx, d.propertiesId);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: key(d.propertiesId, d.formerParentId) + ":reconciled",
    eventType: "properties-parent-credit-handover-reconciled",
    sourceCompanyId: d.propertiesId,
    actorUserId: input.userId,
    sourceReference: String(event.id),
    payload: { eventId: event.id, passed: true, beforeTotals: before.totals, afterTotals: after.totals },
  });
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
