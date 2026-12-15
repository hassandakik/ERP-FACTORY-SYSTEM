import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { type AuditInput } from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { assertTestCutoverDatabase } from "../propertiesTestCutoverAuthority";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { auditDigest, exactAmount } from "../payment-core/cutoverAuditCore";
import { planPropertiesCreditHandover, type CreditBalance } from "./planPropertiesCreditHandover";
import {
  enrolledHandoverScope,
  exactZeroSum,
  handoverReportingPairs,
  reviewEnrollmentCreditPair,
  verifiedTestCutoverEvent,
  type Mapping,
} from "./creditHandoverEnrollmentReview";

export const EVENT = "properties-parent-credit-handover-committed";
export const key = (p: number, f: number) => "properties-parent-credit-handover:v1:" + p + ":" + f;
export type { Mapping };
export async function prior(tx: DbTransaction, p: number, f: number) {
  return (
    (
      await tx
        .select()
        .from(intercompanyAuditEvents)
        .where(
          and(
            eq(intercompanyAuditEvents.eventKey, key(p, f)),
            eq(intercompanyAuditEvents.eventType, EVENT),
            eq(intercompanyAuditEvents.sourceCompanyId, p)
          )
        )
        .limit(1)
    )[0] ?? null
  );
}
export async function historyOf(tx: DbTransaction, companyId: number, accountId: number, exclude: number[] = []) {
  return tx
    .select({ entry: voucherEntries, voucher: vouchers })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        eq(voucherEntries.ledgerAccountId, accountId),
        eq(vouchers.companyId, companyId),
        exclude.length
          ? sql`${vouchers.id} NOT IN (${sql.join(
              exclude.map((id) => sql`${id}`),
              sql`,`
            )})`
          : undefined
      )
    )
    .orderBy(voucherEntries.id);
}
type HandoverBalanceRow = { companyId: number; accountId: number; signedClosing: string; unused: boolean };

/** Reads each handover account once, recording its balance and statement history digest. */
function handoverBalanceReader(tx: DbTransaction, lock: boolean, day: string) {
  const balances: CreditBalance[] = [],
    historyDigests: { companyId: number; accountId: number; digest: string; entryCount: number }[] = [];
  const owners = new Map<number, number>();
  const balance = async (companyId: number, id: number) => {
    if (owners.has(id)) throw new Error("Duplicate handover account identity");
    owners.set(id, companyId);
    await assertTransactionCompanyScope(tx, companyId);
    const q = tx
      .select()
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.id, id), eq(ledgerAccounts.companyId, companyId)));
    const [account] = await (lock ? q.for("update") : q);
    if (!account || !account.active || account.deletedAt) throw new Error(`Original active account unavailable: ${id}`);
    const all = await getPartyBalance(tx, { companyId, kind: "ledger", id });
    const dated = await getPartyBalance(tx, { companyId, kind: "ledger", id, asOf: day });
    if (
      !all ||
      !dated ||
      all.openingSideAssumed ||
      !exactAmount(all.closing).eq(all.historicalBaseClosing) ||
      !exactAmount(all.closing).eq(dated.closing)
    )
      throw new Error(`Unresolved FX, opening or future-dated balance for #${id}`);
    const history = await historyOf(tx, companyId, id);
    historyDigests.push({ companyId, accountId: id, digest: auditDigest(history), entryCount: history.length });
    const row = {
      companyId,
      accountId: id,
      signedClosing: exactAmount(all.closing).toFixed(2),
      unused: history.length === 0 && exactAmount(all.masterOpening).isZero(),
    };
    balances.push(row);
    return row;
  };
  return { balance, balances, historyDigests };
}

function handoverReview(
  scope: { database: string; cutoverEventId: number; day: string; ids: number[] },
  parts: {
    p: number;
    f: number;
    plan: ReturnType<typeof planPropertiesCreditHandover>;
    mappings: Mapping[];
    clearing: { id: number; left: HandoverBalanceRow; right: HandoverBalanceRow };
    historyDigests: ReturnType<typeof handoverBalanceReader>["historyDigests"];
    linkSnapshots: unknown[];
    balances: CreditBalance[];
  }
) {
  const { left, right } = parts.clearing;
  return {
    database: scope.database,
    cutoverEventId: scope.cutoverEventId,
    asOf: scope.day,
    formerParentId: parts.f,
    propertiesId: parts.p,
    companyIds: scope.ids,
    plan: parts.plan,
    mappings: parts.mappings,
    clearing: {
      propertiesId: left.accountId,
      formerId: right.accountId,
      propertiesBalance: left.signedClosing,
      formerBalance: right.signedClosing,
      pairId: parts.clearing.id,
    },
    historyDigests: parts.historyDigests,
    linkDigest: auditDigest(parts.linkSnapshots),
    balances: parts.balances,
  };
}

export async function prepare(tx: DbTransaction, input: AuditInput, authorized: number[], lock: boolean) {
  const p = input.propertiesCompanyId,
    f = input.erpCompanyId;
  const scope = { p, f, lock };
  await assertTransactionCompanyScope(tx, p);
  const actual = await tx.execute<{ db: string }>(sql`SELECT current_database() AS db`);
  const database = assertTestCutoverDatabase(actual.rows[0]?.db ?? "");
  if (await prior(tx, p, f)) throw new TradingImportError(409, "Credit handover already committed");
  const cutover = await verifiedTestCutoverEvent(tx, scope, database);
  const day = await companyBusinessDate(p, tx);
  if (input.asOf !== day) throw new TradingImportError(409, "Choose today's Properties business date before reviewing");
  const { enrollments, ids, topology } = await enrolledHandoverScope(tx, scope, authorized);
  const { pairs, clearing } = await handoverReportingPairs(tx, scope, enrollments);
  const { balance, balances, historyDigests } = handoverBalanceReader(tx, lock, day);
  const mappings: Mapping[] = [],
    linkSnapshots: unknown[] = [];
  const ctx = { ...scope, tx, day, pairs, topology, balance };
  for (const e of enrollments) {
    const mapping = await reviewEnrollmentCreditPair(ctx, e, linkSnapshots);
    if (mapping) mappings.push(mapping);
  }
  const left = await balance(p, clearing.leftLedgerAccountId),
    right = await balance(f, clearing.rightLedgerAccountId);
  if (!exactZeroSum(left, right)) throw new Error("Original migration clearing pair does not reconcile");
  const plan = planPropertiesCreditHandover({ formerParentId: f, propertiesId: p, enrollments, balances });
  const data = handoverReview(
    { database, cutoverEventId: cutover.id, day, ids },
    {
      p,
      f,
      plan,
      mappings,
      clearing: { id: clearing.id, left, right },
      historyDigests,
      linkSnapshots,
      balances,
    }
  );
  await assertTransactionCompanyScope(tx, p);
  return { data, digest: auditDigest(data), postingAuthorized: false as const };
}
