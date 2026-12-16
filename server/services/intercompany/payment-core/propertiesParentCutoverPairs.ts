import { eq } from "drizzle-orm";
import {
  companySettings,
  intercompanyRelationshipPolicies,
  propertiesCutoverReportingPairs,
  propertiesPurchasingEnrollments,
} from "@shared/schema";
import { type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { defined } from "@shared/defined";
import { ensureExactCreditPair, newZeroOpeningCredit } from "./propertiesCutoverCreditPairs";
import type { applyHistoricalOtwRehearsalTx } from "./applyHistoricalOtwRehearsalTx";
import type { preparePropertiesParentCutoverPlan } from "../prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";

type PairRow = ReturnType<typeof preparePropertiesParentCutoverPlan>["data"]["pairRows"][number];
type Policy = typeof intercompanyRelationshipPolicies.$inferSelect;
type GroupBridge = Awaited<ReturnType<typeof applyHistoricalOtwRehearsalTx>>["groupBridge"];
export type CutoverCompanies = { properties: number; former: number };
export type CutoverStamp = { properties: number; cutoverDigest: string; effectiveDate: string };

function reviewedPolicyChanged(policy: Policy | undefined, row: PairRow, properties: number) {
  return (
    !policy ||
    !policy.tradeEnabled ||
    policy.version !== row.relationshipVersion ||
    policy.destinationCompanyId !== row.companyId ||
    policy.sourceCompanyId !== properties ||
    policy.destinationSupplierId !== row.resaleSupplierId ||
    policy.sourceReceivableAccountId !== row.sourceReceivableAccountId
  );
}

async function lockReviewedPairState(tx: DbTransaction, row: PairRow, properties: number) {
  const relationshipId = defined(row.relationshipId, "cutover pair relationship id");
  const [policy] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(eq(intercompanyRelationshipPolicies.id, relationshipId))
    .for("update");
  if (reviewedPolicyChanged(policy, row, properties)) throw new Error("Reviewed trading policy changed");
  const [settings] = await tx
    .select()
    .from(companySettings)
    .where(eq(companySettings.companyId, row.companyId))
    .for("update");
  if ((settings?.parentCreditAccountId ?? null) !== row.oldCreditAccountId)
    throw new Error("Original child credit setting changed");
  return relationshipId;
}

async function linkLegacyCreditPair(tx: DbTransaction, row: PairRow, former: number) {
  let legacyLinkId: number | null = null;
  if (row.oldCreditAccountId !== null && row.oldParentReceivableAccountId !== null) {
    legacyLinkId = await ensureExactCreditPair(
      tx,
      former,
      row.oldParentReceivableAccountId,
      row.companyId,
      row.oldCreditAccountId,
      "Properties cutover: archived original parent credit"
    );
  }
  return legacyLinkId;
}

/** Account changes here are metadata/new zero-opening ledgers only. */
export async function provisionCutoverCreditPair(tx: DbTransaction, row: PairRow, companies: CutoverCompanies) {
  const { properties, former } = companies;
  await assertTransactionCompanyScope(tx, row.companyId);
  const relationshipId = await lockReviewedPairState(tx, row, properties);
  const childCreditId = await newZeroOpeningCredit(
    tx,
    row.companyId,
    row.newCreditPair.childCode,
    "Properties Credit — separate parent account",
    "Liability"
  );
  const parentReceivableId = await newZeroOpeningCredit(
    tx,
    properties,
    row.newCreditPair.parentCode,
    row.companyName + " — Properties parent account",
    "Asset"
  );
  const legacyLinkId = await linkLegacyCreditPair(tx, row, former);
  const newLinkId = await ensureExactCreditPair(
    tx,
    properties,
    parentReceivableId,
    row.companyId,
    childCreditId,
    "Properties cutover: separate new parent credit"
  );
  await assertTransactionCompanyScope(tx, row.companyId);
  await tx
    .insert(companySettings)
    .values({ companyId: row.companyId, parentCreditAccountId: childCreditId })
    .onConflictDoUpdate({
      target: companySettings.companyId,
      set: { parentCreditAccountId: childCreditId, updatedAt: new Date() },
    });
  return { ...row, relationshipId, childCreditId, parentReceivableId, legacyLinkId, newLinkId };
}

export type ProvisionedPair = Awaited<ReturnType<typeof provisionCutoverCreditPair>>;

export async function enrollCutoverPairs(tx: DbTransaction, pairs: ProvisionedPair[], stamp: CutoverStamp) {
  for (const pair of pairs) {
    await assertTransactionCompanyScope(tx, pair.companyId);
    await tx.insert(propertiesPurchasingEnrollments).values({
      erpCompanyId: pair.companyId,
      propertiesCompanyId: stamp.properties,
      formerParentCompanyId: pair.oldParentId,
      relationshipId: pair.relationshipId,
      formerChildCreditAccountId: pair.oldCreditAccountId,
      formerParentReceivableAccountId: pair.oldParentReceivableAccountId,
      newChildCreditAccountId: pair.childCreditId,
      newParentReceivableAccountId: pair.parentReceivableId,
      cutoverDigest: stamp.cutoverDigest,
      effectiveDate: stamp.effectiveDate,
    });
  }
}

type ReportingPair = typeof propertiesCutoverReportingPairs.$inferInsert;

function legacyCreditReportingPair(
  pair: ProvisionedPair,
  base: Omit<ReportingPair, "pairKind" | "leftCompanyId" | "leftLedgerAccountId">
) {
  if (pair.oldParentId !== null && pair.oldCreditAccountId !== null && pair.oldParentReceivableAccountId !== null)
    return [
      {
        ...base,
        pairKind: "legacy-credit",
        leftCompanyId: pair.oldParentId,
        leftLedgerAccountId: pair.oldParentReceivableAccountId,
        rightLedgerAccountId: pair.oldCreditAccountId,
      },
    ];
  return [];
}

function pairReportingRows(pair: ProvisionedPair, groupBridge: GroupBridge, stamp: CutoverStamp): ReportingPair[] {
  const { properties } = stamp;
  const base = {
    erpCompanyId: pair.companyId,
    rightCompanyId: pair.companyId,
    cutoverDigest: stamp.cutoverDigest,
    effectiveDate: stamp.effectiveDate,
  };
  const rows: ReportingPair[] = [
    {
      ...base,
      pairKind: "new-credit",
      leftCompanyId: properties,
      leftLedgerAccountId: pair.parentReceivableId,
      rightLedgerAccountId: pair.childCreditId,
    },
    ...legacyCreditReportingPair(pair, base),
  ];
  if (!pair.sourceReceivableAccountId || !pair.resaleSupplierId)
    throw new Error("Verified resale reporting pair missing");
  rows.push({
    ...base,
    pairKind: "resale",
    leftCompanyId: properties,
    leftLedgerAccountId: pair.sourceReceivableAccountId,
    rightSupplierId: pair.resaleSupplierId,
  });
  const bridge = groupBridge.find((b) => b.companyId === pair.companyId);
  if (bridge)
    rows.push({
      ...base,
      pairKind: "migration-clearing",
      leftCompanyId: properties,
      leftLedgerAccountId: bridge.propertiesClearingAccountId,
      rightLedgerAccountId: bridge.erpClearingAccountId,
    });
  return rows;
}

/** Exact reporting identities: new credit, legacy credit, resale and migration clearing. */
export function cutoverReportingPairs(pairs: ProvisionedPair[], groupBridge: GroupBridge, stamp: CutoverStamp) {
  const exactPairs: ReportingPair[] = [];
  for (const pair of pairs) exactPairs.push(...pairReportingRows(pair, groupBridge, stamp));
  return exactPairs;
}
