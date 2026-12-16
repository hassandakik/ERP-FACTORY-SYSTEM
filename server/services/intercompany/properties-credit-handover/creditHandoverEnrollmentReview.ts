import { and, eq, inArray, or } from "drizzle-orm";
import {
  companies,
  companySettings,
  intercompanyAccountLinks,
  intercompanyAuditEvents,
  propertiesCutoverReportingPairs,
  propertiesPurchasingEnrollments,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { exactAmount } from "../payment-core/cutoverAuditCore";
import type { CreditHandoverMapping } from "../projectCreditPairs";
import { defined } from "@shared/defined";

export type Mapping = CreditHandoverMapping & {
  name: string;
  legacyPairId: number;
  newPairId: number;
  retiredLinkIds: number[];
};
type Enrollment = typeof propertiesPurchasingEnrollments.$inferSelect;
type ReportingPair = typeof propertiesCutoverReportingPairs.$inferSelect;
type Company = typeof companies.$inferSelect;
type AccountLink = typeof intercompanyAccountLinks.$inferSelect;
type HandoverBalance = { signedClosing: string };
export type HandoverScope = { p: number; f: number; lock: boolean };

/** The handover follows a verified, committed isolated test cutover in this database. */
export async function verifiedTestCutoverEvent(tx: DbTransaction, scope: HandoverScope, database: string) {
  const { p, f } = scope;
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
  return cutover;
}

export async function enrolledHandoverScope(tx: DbTransaction, scope: HandoverScope, authorized: number[]) {
  const { p, f, lock } = scope;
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
  return { enrollments, ids, topology };
}

export async function handoverReportingPairs(tx: DbTransaction, scope: HandoverScope, enrollments: Enrollment[]) {
  const { p, f } = scope;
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
  return { pairs, clearing: { ...clearing, rightLedgerAccountId: clearing.rightLedgerAccountId } };
}

export type EnrollmentReviewContext = HandoverScope & {
  tx: DbTransaction;
  day: string;
  pairs: ReportingPair[];
  topology: Company[];
  balance: (companyId: number, id: number) => Promise<HandoverBalance>;
};
type FormerPair = Enrollment & { formerChildCreditAccountId: number; formerParentReceivableAccountId: number };

function verifiedReportingPairs(ctx: EnrollmentReviewContext, e: FormerPair) {
  const { pairs, p, f } = ctx;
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
  return { legacy, next };
}

async function creditAccountLinks(ctx: EnrollmentReviewContext, e: FormerPair) {
  const accountIds = [
    e.formerChildCreditAccountId,
    e.formerParentReceivableAccountId,
    e.newChildCreditAccountId,
    e.newParentReceivableAccountId,
  ];
  const q = ctx.tx
    .select()
    .from(intercompanyAccountLinks)
    .where(
      or(
        inArray(intercompanyAccountLinks.sourceLedgerAccountId, accountIds),
        inArray(intercompanyAccountLinks.destLedgerAccountId, accountIds)
      )
    )
    .orderBy(intercompanyAccountLinks.id);
  return ctx.lock ? q.for("update") : q;
}

function linksPair(l: AccountLink, a: number, ai: number, b: number, bi: number) {
  return (
    (l.sourceCompanyId === a &&
      l.sourceLedgerAccountId === ai &&
      l.destCompanyId === b &&
      l.destLedgerAccountId === bi) ||
    (l.destCompanyId === a && l.destLedgerAccountId === ai && l.sourceCompanyId === b && l.sourceLedgerAccountId === bi)
  );
}

function retiredCreditLinks(ctx: EnrollmentReviewContext, e: FormerPair, links: AccountLink[]) {
  const { p, f } = ctx;
  const active = links.filter((l) => l.active);
  const oldLink = (l: AccountLink) =>
    linksPair(l, f, e.formerParentReceivableAccountId, e.erpCompanyId, e.formerChildCreditAccountId);
  const newLink = (l: AccountLink) =>
    linksPair(l, p, e.newParentReceivableAccountId, e.erpCompanyId, e.newChildCreditAccountId);
  if (!active.some(oldLink) || !active.some(newLink) || active.some((l) => !oldLink(l) && !newLink(l)))
    throw new Error(`Unresolved credit account link for ${e.erpCompanyId}`);
  return active;
}

function formerCreditPair(ctx: EnrollmentReviewContext, e: Enrollment): FormerPair {
  if (
    e.formerParentCompanyId !== ctx.f ||
    e.formerChildCreditAccountId === null ||
    e.formerParentReceivableAccountId === null
  )
    throw new Error("Missing former credit pair");
  return {
    ...e,
    formerChildCreditAccountId: e.formerChildCreditAccountId,
    formerParentReceivableAccountId: e.formerParentReceivableAccountId,
  };
}

/** Verify one enrolled child's current and former credit pairs. The former parent itself has no mapping. */
export async function reviewEnrollmentCreditPair(
  ctx: EnrollmentReviewContext,
  e: Enrollment,
  linkSnapshots: unknown[]
): Promise<Mapping | null> {
  const { tx, p, f } = ctx;
  await assertTransactionCompanyScope(tx, e.erpCompanyId);
  const [settings] = await tx.select().from(companySettings).where(eq(companySettings.companyId, e.erpCompanyId));
  if (settings?.parentCreditAccountId !== e.newChildCreditAccountId)
    throw new Error(`Current child credit setting changed: ${e.erpCompanyId}`);
  const b = await ctx.balance(e.erpCompanyId, e.newChildCreditAccountId),
    r = await ctx.balance(p, e.newParentReceivableAccountId);
  if (e.erpCompanyId === f) {
    if (!exactZeroSum(b, r)) throw new Error("Former parent new credit pair does not reconcile");
    return null;
  }
  const former = formerCreditPair(ctx, e);
  await ctx.balance(e.erpCompanyId, former.formerChildCreditAccountId);
  await ctx.balance(f, former.formerParentReceivableAccountId);
  const { legacy, next } = verifiedReportingPairs(ctx, former);
  const links = await creditAccountLinks(ctx, former);
  const active = retiredCreditLinks(ctx, former, links);
  linkSnapshots.push(...links);
  return {
    companyId: e.erpCompanyId,
    name: defined(
      ctx.topology.find((c) => c.id === e.erpCompanyId),
      `company ${e.erpCompanyId}`
    ).name,
    formerParentId: f,
    propertiesId: p,
    originalChildAccountId: former.formerChildCreditAccountId,
    formerReceivableId: former.formerParentReceivableAccountId,
    unusedChildAccountId: e.newChildCreditAccountId,
    propertiesReceivableId: e.newParentReceivableAccountId,
    effectiveDate: ctx.day,
    legacyPairId: legacy.id,
    newPairId: next.id,
    retiredLinkIds: active.map((l) => l.id),
  };
}

export function exactZeroSum(a: HandoverBalance, b: HandoverBalance) {
  return exactAmount(a.signedClosing).plus(b.signedClosing).isZero();
}
