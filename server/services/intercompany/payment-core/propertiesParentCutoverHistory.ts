import { eq, sql } from "drizzle-orm";
import {
  companies,
  systemSettings,
  intercompanyAuditEvents,
  propertiesPurchasingEnrollments,
  propertiesCutoverPoHistory,
  propertiesCutoverVoucherHistory,
} from "@shared/schema";
import { type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { auditDigest } from "./cutoverAuditCore";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import type { applyHistoricalOtwRehearsalTx } from "./applyHistoricalOtwRehearsalTx";
import type { preparePropertiesParentCutoverPlan } from "../prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import type { CutoverBaseline } from "./supplierTransferPlan";
import type { ProvisionedPair } from "./propertiesParentCutoverPairs";
import type { CutoverActor } from "./applySupplierTransferRehearsalTx";

type PlanData = ReturnType<typeof preparePropertiesParentCutoverPlan>["data"];
type Topology = PlanData["topology"];
type HistoricalPo = PlanData["historicalPos"][number];
type OtwResult = Awaited<ReturnType<typeof applyHistoricalOtwRehearsalTx>>;
type Data = CutoverBaseline["data"];

/** Lock enrollment, company topology and the global parent before any write. */
export async function lockCutoverStartState(tx: DbTransaction, data: Data, topology: Topology) {
  const existing = await tx.select().from(propertiesPurchasingEnrollments).for("update");
  if (existing.length) throw new Error("Existing Properties cutover enrollment requires separate recovery");
  const current = await tx
    .select({
      id: companies.id,
      name: companies.name,
      code: companies.code,
      parentCompanyId: companies.parentCompanyId,
      companyType: companies.companyType,
      active: companies.active,
      baseCurrency: companies.baseCurrency,
    })
    .from(companies)
    .orderBy(companies.id)
    .for("update");
  if (auditDigest(current) !== auditDigest(data.topology)) throw new Error("Company topology changed since baseline");
  const [global] = await tx
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, "parentCompanyId"))
    .for("update");
  if (global?.value !== topology.globalParentBefore) throw new Error("Original global parent changed");
}

export async function captureCutoverControls(tx: DbTransaction, companyIds: number[], asOf: string) {
  const controls = [];
  for (const companyId of companyIds) {
    await assertTransactionCompanyScope(tx, companyId);
    controls.push(await collectCutoverCompanyControls(tx, companyId, asOf));
  }
  return controls;
}

/** Freeze ORIGINAL PO identities and original supplier-tagged voucher history,
 * not the newly created resale vouchers. Unknown parent provenance is held. */
export function protectedHistoricalVoucherIds(
  data: Data,
  historicalPos: HistoricalPo[],
  otw: OtwResult,
  pairs: ProvisionedPair[]
) {
  const voucherIds = new Set<number>();
  for (const row of historicalPos) {
    if (row.originalPurchaseVoucherId !== null) voucherIds.add(row.originalPurchaseVoucherId);
    if (row.originalParentVoucherId !== null) voucherIds.add(row.originalParentVoucherId);
  }
  const oldSupplierIds = new Set(otw.supplierResults.results.map((r) => r.sourceSupplierId));
  for (const line of data.documents.entries)
    if (line.supplierId !== null && oldSupplierIds.has(line.supplierId)) voucherIds.add(line.voucherId);
  // Original subsidiary corrections and legacy parent journals are still
  // protected even when a marker is absent (their supplier/credit rows are
  // captured in the baseline). Include journals touching a reviewed old pair.
  const oldAccounts = new Set(
    pairs.flatMap((p) =>
      [p.oldCreditAccountId, p.oldParentReceivableAccountId].filter((id): id is number => id !== null)
    )
  );
  for (const line of data.documents.entries)
    if (line.ledgerAccountId !== null && oldAccounts.has(line.ledgerAccountId)) voucherIds.add(line.voucherId);
  return voucherIds;
}

export async function archiveUnconvertedPoHistory(
  tx: DbTransaction,
  unconvertedHistory: HistoricalPo[],
  cutoverDigest: string,
  returnIds: boolean
) {
  const archivedPoIds: number[] = [];
  for (let start = 0; start < unconvertedHistory.length; start += 1000) {
    const insert = tx.insert(propertiesCutoverPoHistory).values(
      unconvertedHistory.slice(start, start + 1000).map((row) => ({
        poId: row.poId,
        companyId: row.companyId,
        originalPoNumber: row.originalPoNumber,
        originalPurchaseVoucherId: row.originalPurchaseVoucherId,
        originalParentCompanyId: row.originalParentCompanyId,
        originalParentVoucherId: row.originalParentVoucherId,
        status: row.status,
        cutoverDigest,
      }))
    );
    if (returnIds) {
      const inserted = await insert.returning({ poId: propertiesCutoverPoHistory.poId });
      archivedPoIds.push(...inserted.map((row) => row.poId));
    } else {
      await insert;
    }
  }
  return archivedPoIds;
}

export async function archiveVoucherHistory(
  tx: DbTransaction,
  archived: Data["documents"]["voucherRows"],
  cutoverDigest: string
) {
  for (let start = 0; start < archived.length; start += 1000) {
    await tx
      .insert(propertiesCutoverVoucherHistory)
      .values(
        archived.slice(start, start + 1000).map((v) => ({ voucherId: v.id, companyId: v.companyId, cutoverDigest }))
      );
  }
}

/** Explicitly detach Properties FIRST if it used to be a child. */
export async function switchParentTopology(tx: DbTransaction, topology: Topology) {
  for (const change of topology.changes) {
    await tx.update(companies).set({ parentCompanyId: change.newParentId }).where(eq(companies.id, change.companyId));
  }
  await tx
    .update(systemSettings)
    .set({ value: topology.globalParentAfter, updatedAt: new Date() })
    .where(eq(systemSettings.key, "parentCompanyId"));
}

/** The trusted database scope omits its primary company from the secondary
 * list. Once we switch current_company_id to an ERP child, enrollment
 * triggers must still see both verified account owners. Include the original
 * primary for this transaction only; never enable maintenance or add an
 * unapproved company. FORCE RLS and the enrollment triggers stay enabled. */
export async function includeEnrollmentCompanies(tx: DbTransaction, properties: number, pairs: ProvisionedPair[]) {
  const scope = getDatabaseScopeRuntimeContext();
  if (scope?.kind !== "tenant") return;
  const allowed = [...new Set([scope.companyId, ...scope.authorizedCompanyIds])].sort((a, b) => a - b);
  if (
    scope.scopeMode !== "authorized-companies" ||
    scope.companyId !== properties ||
    pairs.some((pair) => !allowed.includes(pair.companyId))
  )
    throw new Error("Parent enrollment requires the verified Properties and ERP company scope");
  await tx.execute(sql`SELECT set_config('app.authorized_company_ids', ${allowed.join(",")}, true)`);
}

export async function assertFinalParentTopology(tx: DbTransaction, topology: Topology) {
  const finalTopology = await tx
    .select({
      id: companies.id,
      name: companies.name,
      parentCompanyId: companies.parentCompanyId,
      companyType: companies.companyType,
      active: companies.active,
      baseCurrency: companies.baseCurrency,
    })
    .from(companies)
    .orderBy(companies.id);
  const intended = topology.topologyAfter.map(({ id, name, parentCompanyId, companyType, active, baseCurrency }) => ({
    id,
    name,
    parentCompanyId,
    companyType,
    active,
    baseCurrency,
  }));
  if (auditDigest(finalTopology) !== auditDigest(intended)) throw new Error("Parent topology did not reconcile");
  const [globalAfter] = await tx.select().from(systemSettings).where(eq(systemSettings.key, "parentCompanyId"));
  if (globalAfter?.value !== topology.globalParentAfter) throw new Error("Global parent did not reconcile");
}

export async function recordParentCutoverAuditEvent(
  tx: DbTransaction,
  event: {
    properties: number;
    former: number;
    eventType: string;
    actorUserId: CutoverActor["userId"];
    payload: Record<string, unknown>;
  }
) {
  await assertTransactionCompanyScope(tx, event.properties);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "properties-parent-cutover:v1:" + event.former,
    eventType: event.eventType,
    sourceCompanyId: event.properties,
    actorUserId: event.actorUserId,
    sourceReference: String(event.former),
    payload: event.payload,
  });
}
