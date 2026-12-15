import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  companies,
  companySettings,
  intercompanyAccountLinks,
  intercompanyAuditEvents,
  ledgerAccounts,
  propertiesCutoverReportingPairs,
  propertiesPurchasingEnrollments,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { type AuditInput } from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { assertTestCutoverDatabase } from "../propertiesTestCutoverAuthority";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { auditDigest, exactAmount } from "../payment-core/cutoverAuditCore";
import { planPropertiesCreditHandover, type CreditBalance } from "./planPropertiesCreditHandover";
import type { CreditHandoverMapping } from "../projectCreditPairs";
import { defined } from "@shared/defined";

export const EVENT = "properties-parent-credit-handover-committed";
export const key = (p: number, f: number) => "properties-parent-credit-handover:v1:" + p + ":" + f;
export type Mapping = CreditHandoverMapping & {
  name: string;
  legacyPairId: number;
  newPairId: number;
  retiredLinkIds: number[];
};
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
export async function prepare(tx: DbTransaction, input: AuditInput, authorized: number[], lock: boolean) {
  const p = input.propertiesCompanyId,
    f = input.erpCompanyId;
  await assertTransactionCompanyScope(tx, p);
  const actual = await tx.execute<{ db: string }>(sql`SELECT current_database() AS db`);
  const database = assertTestCutoverDatabase(actual.rows[0]?.db ?? "");
  if (await prior(tx, p, f)) throw new TradingImportError(409, "Credit handover already committed");
  const [cutover] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, "properties-isolated-test-cutover:v1:" + f),
        eq(intercompanyAuditEvents.sourceCompanyId, p),
        eq(intercompanyAuditEvents.eventType, "properties-isolated-test-cutover-committed")
      )
    )
    .limit(1);
  const payload = cutover?.payload as
    { committed?: boolean; database?: string; productionActivationAuthorized?: boolean } | undefined;
  if (
    !cutover ||
    payload?.committed !== true ||
    payload.database !== database ||
    payload.productionActivationAuthorized !== false
  )
    throw new Error("Verified committed test cutover required");
  const day = await companyBusinessDate(p, tx);
  if (input.asOf !== day) throw new TradingImportError(409, "Choose today's Properties business date before reviewing");
  const eQuery = tx
    .select()
    .from(propertiesPurchasingEnrollments)
    .where(eq(propertiesPurchasingEnrollments.propertiesCompanyId, p))
    .orderBy(propertiesPurchasingEnrollments.erpCompanyId);
  const enrollments = await (lock ? eQuery.for("update") : eQuery);
  const ids = [p, ...enrollments.map((e) => e.erpCompanyId)].sort((a, b) => a - b);
  if (!enrollments.length || ids.some((id) => !authorized.includes(id)))
    throw new Error("Complete enrolled company scope required");
  const root = enrollments.find((e) => e.erpCompanyId === f);
  if (!root || root.formerParentCompanyId !== null) throw new Error("Original parent enrollment mismatch");
  const topology = await tx.select().from(companies).where(inArray(companies.id, ids));
  if (topology.length !== ids.length || topology.some((c) => !c.active || (c.id !== p && c.parentCompanyId !== p)))
    throw new Error("Enrolled parent topology changed");
  const pairs = await tx
    .select()
    .from(propertiesCutoverReportingPairs)
    .where(
      inArray(
        propertiesCutoverReportingPairs.erpCompanyId,
        enrollments.map((e) => e.erpCompanyId)
      )
    );
  const clearing = pairs.find(
    (x) =>
      x.erpCompanyId === f && x.pairKind === "migration-clearing" && x.leftCompanyId === p && x.rightCompanyId === f
  );
  if (!clearing?.rightLedgerAccountId) throw new Error("Reviewed original migration clearing pair missing");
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
  const mappings: Mapping[] = [],
    linkSnapshots: unknown[] = [];
  for (const e of enrollments) {
    await assertTransactionCompanyScope(tx, e.erpCompanyId);
    const [settings] = await tx.select().from(companySettings).where(eq(companySettings.companyId, e.erpCompanyId));
    if (settings?.parentCreditAccountId !== e.newChildCreditAccountId)
      throw new Error(`Current child credit setting changed: ${e.erpCompanyId}`);
    const b = await balance(e.erpCompanyId, e.newChildCreditAccountId),
      r = await balance(p, e.newParentReceivableAccountId);
    if (e.erpCompanyId === f) {
      if (!exactAmount(b.signedClosing).plus(r.signedClosing).isZero())
        throw new Error("Former parent new credit pair does not reconcile");
      continue;
    }
    if (
      e.formerParentCompanyId !== f ||
      e.formerChildCreditAccountId === null ||
      e.formerParentReceivableAccountId === null
    )
      throw new Error("Missing former credit pair");
    const formerChildId = e.formerChildCreditAccountId,
      formerReceivableId = e.formerParentReceivableAccountId;
    await balance(e.erpCompanyId, e.formerChildCreditAccountId);
    await balance(f, e.formerParentReceivableAccountId);
    const legacy = pairs.find((x) => x.erpCompanyId === e.erpCompanyId && x.pairKind === "legacy-credit");
    const next = pairs.find((x) => x.erpCompanyId === e.erpCompanyId && x.pairKind === "new-credit");
    if (
      !legacy ||
      !next ||
      legacy.leftCompanyId !== f ||
      legacy.leftLedgerAccountId !== e.formerParentReceivableAccountId ||
      legacy.rightLedgerAccountId !== e.formerChildCreditAccountId ||
      next.leftCompanyId !== p ||
      next.leftLedgerAccountId !== e.newParentReceivableAccountId ||
      next.rightLedgerAccountId !== e.newChildCreditAccountId
    )
      throw new Error("Original reporting pair mismatch");
    const accountIds = [
      e.formerChildCreditAccountId,
      e.formerParentReceivableAccountId,
      e.newChildCreditAccountId,
      e.newParentReceivableAccountId,
    ];
    const q = tx
      .select()
      .from(intercompanyAccountLinks)
      .where(
        or(
          inArray(intercompanyAccountLinks.sourceLedgerAccountId, accountIds),
          inArray(intercompanyAccountLinks.destLedgerAccountId, accountIds)
        )
      )
      .orderBy(intercompanyAccountLinks.id);
    const links = await (lock ? q.for("update") : q);
    const matches = (l: (typeof links)[number], a: number, ai: number, b: number, bi: number) =>
      (l.sourceCompanyId === a &&
        l.sourceLedgerAccountId === ai &&
        l.destCompanyId === b &&
        l.destLedgerAccountId === bi) ||
      (l.destCompanyId === a &&
        l.destLedgerAccountId === ai &&
        l.sourceCompanyId === b &&
        l.sourceLedgerAccountId === bi);
    const active = links.filter((l) => l.active);
    const oldLink = (l: (typeof links)[number]) => matches(l, f, formerReceivableId, e.erpCompanyId, formerChildId);
    const newLink = (l: (typeof links)[number]) =>
      matches(l, p, e.newParentReceivableAccountId, e.erpCompanyId, e.newChildCreditAccountId);
    if (!active.some(oldLink) || !active.some(newLink) || active.some((l) => !oldLink(l) && !newLink(l)))
      throw new Error(`Unresolved credit account link for ${e.erpCompanyId}`);
    linkSnapshots.push(...links);
    mappings.push({
      companyId: e.erpCompanyId,
      name: defined(
        topology.find((c) => c.id === e.erpCompanyId),
        `company ${e.erpCompanyId}`
      ).name,
      formerParentId: f,
      propertiesId: p,
      originalChildAccountId: e.formerChildCreditAccountId,
      formerReceivableId: e.formerParentReceivableAccountId,
      unusedChildAccountId: e.newChildCreditAccountId,
      propertiesReceivableId: e.newParentReceivableAccountId,
      effectiveDate: day,
      legacyPairId: legacy.id,
      newPairId: next.id,
      retiredLinkIds: active.map((l) => l.id),
    });
  }
  const left = await balance(p, clearing.leftLedgerAccountId),
    right = await balance(f, clearing.rightLedgerAccountId);
  if (!exactAmount(left.signedClosing).plus(right.signedClosing).isZero())
    throw new Error("Original migration clearing pair does not reconcile");
  const plan = planPropertiesCreditHandover({ formerParentId: f, propertiesId: p, enrollments, balances });
  const data = {
    database,
    cutoverEventId: cutover.id,
    asOf: day,
    formerParentId: f,
    propertiesId: p,
    companyIds: ids,
    plan,
    mappings,
    clearing: {
      propertiesId: left.accountId,
      formerId: right.accountId,
      propertiesBalance: left.signedClosing,
      formerBalance: right.signedClosing,
      pairId: clearing.id,
    },
    historyDigests,
    linkDigest: auditDigest(linkSnapshots),
    balances,
  };
  await assertTransactionCompanyScope(tx, p);
  return { data, digest: auditDigest(data), postingAuthorized: false as const };
}
