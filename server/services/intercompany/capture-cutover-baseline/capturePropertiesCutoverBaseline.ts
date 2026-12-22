import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { companies } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { getAccessibleCompanyIds } from "../../../security/companyAccessBoundary";
import { eligibleDestinations, withinTrustedPair } from "../getTradingSetup";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { collectCutoverDocuments } from "./collectCutoverDocuments";
import { checkpointCutoverAudit } from "../cutoverAuditResources";
import { collectCutoverCompanyControls, collectCutoverStockMovementEvidence } from "../payment-core/collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "./analyzeCutoverEvidence";
import { buildSupplierBalanceProjection } from "./supplierCutoverProjection";
import { buildPhase2ParentReview,buildPhase2SupplierReview,buildPhase2CreditReview } from "../payment-core/phase2ReviewEvidence";
import {
  auditDigest, BASELINE_VERSION, validCutoverDate, validateSupplierMappings, type SupplierMapping,
} from "../payment-core/cutoverAuditCore";

export type AuditInput = { propertiesCompanyId: number; erpCompanyId: number; asOf: string; userId: string; role: string };

/**
 * Complete-company audit requires Developer authority because old suppliers may have
 * postings in ANY company, including inactive companies. Ordinary pair review remains
 * available to Owners. Never widen scope from a client-provided company list.
 */
export async function withPropertiesCutoverAuditScope<T>(input: AuditInput, operation: (ids: number[]) => Promise<T>) {
  if (!hasRolePermission(input.role, "system.developer")) throw new TradingImportError(403, "Full historical audit requires Developer access across all companies");
  if (!validCutoverDate(input.asOf)) throw new TradingImportError(400, "Choose a valid audit date");
  const { propertiesCompanyId, erpCompanyId, userId, role } = input;
  const eligible = await eligibleDestinations(propertiesCompanyId, userId, role);
  if (!eligible.some((company) => company.id === erpCompanyId)) throw new TradingImportError(403, "ERP company is not authorized for Properties trading");
  const accessible = await getAccessibleCompanyIds(userId);
  const all = await db.select({ id: companies.id }).from(companies).orderBy(companies.id);
  const ids = all.map((company) => company.id);
  if (!ids.length || ids.length > 80 || ids.some((id) => !accessible.has(id))) {
    throw new TradingImportError(409, "Complete authorized company coverage is required; no partial baseline was captured");
  }
  return withinTrustedPair(propertiesCompanyId, ids.filter((id) => id !== propertiesCompanyId), () => operation(ids));
}

export async function loadPropertiesCutoverBaselineTx(tx: DbTransaction, input: AuditInput, ids: number[]) {
  const { propertiesCompanyId, erpCompanyId, asOf } = input;
  const topology = await tx.select({
    id: companies.id, code: companies.code, name: companies.name, parentCompanyId: companies.parentCompanyId,
    companyType: companies.companyType, active: companies.active, baseCurrency: companies.baseCurrency,
  }).from(companies).orderBy(companies.id);
  if (topology.map((c) => c.id).join(",") !== ids.join(",")) throw new TradingImportError(409, "Company topology changed. Capture again.");
  const properties = topology.find((c) => c.id === propertiesCompanyId && c.companyType === "properties" && c.active);
  const erp = topology.find((c) => c.id === erpCompanyId && c.companyType === "erp" && c.active);
  if (!properties || !erp) throw new TradingImportError(409, "Company changed or is no longer eligible");
  const children = topology.filter((c) => c.parentCompanyId === erpCompanyId);
  const related = [...new Set([propertiesCompanyId, erpCompanyId, ...children.map((c) => c.id)])].sort((a, b) => a - b);
  checkpointCutoverAudit();
  const documents = await collectCutoverDocuments(tx, { propertiesCompanyId, erpCompanyId, allCompanyIds: ids, relatedCompanyIds: related });
  checkpointCutoverAudit();
  // Include every original posting company as well as historical parent owners, not just today's parent.
  const affected = [...new Set([
    ...related,
    ...documents.voucherRows.map((v) => v.companyId),
    ...documents.pos.map((po) => po.companyId),
    ...documents.physical.map((c) => c.companyId),
    ...documents.parentMarkers.map((m) => m.companyId),
  ])].sort((a, b) => a - b);
  const controls: Awaited<ReturnType<typeof collectCutoverCompanyControls>>[] = [];
  // Serialize heavy company reads and keep the same repeatable-read snapshot.
  // Include all companies to reconcile supplier-tagged balances and group report inputs.
  for (const id of ids) {
    checkpointCutoverAudit();
    await assertTransactionCompanyScope(tx, id);
    controls.push(await collectCutoverCompanyControls(tx, id, asOf));
  }
  await assertTransactionCompanyScope(tx,propertiesCompanyId);
  const stockItemIds = [...new Set(documents.lines.map((row) => row.line.stockItemId))].sort((a, b) => a - b);
  const stockMovements = await collectCutoverStockMovementEvidence(tx, affected, stockItemIds);
  checkpointCutoverAudit();
  const analysis = analyzeCutoverEvidence({ documents, controls, propertiesCompanyId, erpCompanyId, asOf });
  checkpointCutoverAudit();
  const parentReview=buildPhase2ParentReview(documents,erpCompanyId,asOf);
  const supplierReview=buildPhase2SupplierReview(documents,analysis.supplierRows,erpCompanyId,propertiesCompanyId,
    new Map(topology.map(c=>[c.id,c.companyType])),analysis.internalSupplierIds,new Map(topology.map(c=>[c.id,c.name])));
  const creditReview=buildPhase2CreditReview(documents,erpCompanyId,children.map(c=>c.id),parentReview);
  checkpointCutoverAudit();
  const phase2Review={
    supplierReview,parentReview,creditReview,
    evidenceDigests:{supplierMasters:auditDigest(documents.supplierMasters),purchaseOrders:auditDigest(documents.pos),
      vouchers:auditDigest(documents.voucherRows),entries:auditDigest(documents.entries),
      companyControls:auditDigest(controls),stockMovements:auditDigest(stockMovements)},
    postingAuthorized:false as const,
  };
  const data = {
    schemaVersion: BASELINE_VERSION,
    propertiesCompanyId, erpCompanyId, asOf, topology, affectedCompanyIds: affected,
    // Current inventory is captured at the snapshot; accounting is as of the explicit date.
    inventoryBasis: "current-inventory-at-snapshot",
    ledgerBasis: "historical-usd-debit-positive",
    documents, controls, stockMovements, analysis, phase2Review,
    parentChangeProposal: {
      oldGlobalParentValue: documents.globalParentValue, newGlobalParentId: propertiesCompanyId,
      propertiesCurrentParentId: properties.parentCompanyId, erpCurrentParentId: erp.parentCompanyId,
      formerChildren: children.map((child) => ({ id: child.id, type: child.companyType, active: child.active })),
      // Review every child before reparenting; no existing opening balances are edited.
      manualApprovalRequired: true,
    },
    postingAuthorized: false,
  };
  checkpointCutoverAudit();
  const digest = auditDigest(data);
  checkpointCutoverAudit();
  return { digest, data };
}

export async function capturePropertiesCutoverBaseline(input: AuditInput) {
  return withPropertiesCutoverAuditScope(input, (ids) =>
    db.transaction((tx) => loadPropertiesCutoverBaselineTx(tx, input, ids), { isolationLevel: "repeatable read", accessMode: "read only" })
  );
}

export async function previewPropertiesSupplierMappings(input: AuditInput & {
  baselineDigest: string;
  mappings: SupplierMapping[];
}) {
  const baseline = await capturePropertiesCutoverBaseline(input);
  if (baseline.digest !== input.baselineDigest) {
    throw new TradingImportError(409, "Accounting evidence changed since the audit. Capture a new baseline.");
  }
  const { documents, analysis } = baseline.data;
  try {
    const plan = validateSupplierMappings(
      documents.supplierMasters.filter((s) => s.companyId === input.erpCompanyId),
      documents.supplierMasters.filter((s) => s.companyId === input.propertiesCompanyId),
      input.mappings,
      analysis.internalSupplierIds
    );
    const projection = buildSupplierBalanceProjection(
      analysis.supplierRows.filter((s) => s.ownerCompanyId === input.erpCompanyId),
      analysis.supplierRows.filter((s) => s.ownerCompanyId === input.propertiesCompanyId),
      plan.mappings
    );
    const data = { baselineDigest: baseline.digest, ...plan, projection, postingAuthorized: false };
    return { digest: auditDigest(data), data };
  } catch (error) {
    throw new TradingImportError(400, error instanceof Error ? error.message : "Invalid supplier mappings");
  }
}

/** Freeze a fully enumerated set of review dispositions. Holds are recorded,
 * not waived. A matching manifest is not a migration authorization or a
 * production lock; later cutover must recapture/recheck the baseline. */
export type Phase2FreezeInput=AuditInput&{baselineDigest:string;mappings:SupplierMapping[];parentReviews:Array<{poId:number;action:"retain-proof"|"hold";voucherId:number|null;receivableAccountId:number|null;evidence:string}>;creditReviews:Array<{companyId:number;action:"retain-pair"|"hold";receivableAccountId:number|null;evidence:string}>};
export async function freezePropertiesPhase2Review(input:Phase2FreezeInput){
  return freezePropertiesPhase2ReviewFromBaseline(await capturePropertiesCutoverBaseline(input),input);
}

/** Same validator for the individual and compact full-group review paths. */
export function freezePropertiesPhase2ReviewFromBaseline(baseline:Awaited<ReturnType<typeof capturePropertiesCutoverBaseline>>,input:Phase2FreezeInput){
  verifyFreezeSource(baseline,input);
  const {data}=baseline,d=data.documents,review=data.phase2Review;
  try{
    const mappings=validateSupplierMappings(d.supplierMasters.filter(s=>s.companyId===input.erpCompanyId),d.supplierMasters.filter(s=>s.companyId===input.propertiesCompanyId),input.mappings,data.analysis.internalSupplierIds);
    if(mappings.unresolvedSourceSupplierIds.length)throw new Error("Every source supplier needs an explicit disposition");
    const parentReviews=input.parentReviews.slice().sort((a,b)=>a.poId-b.poId);
    const creditReviews=input.creditReviews.slice().sort((a,b)=>a.companyId-b.companyId);
    if(new Set(parentReviews.map(r=>r.poId)).size!==parentReviews.length||parentReviews.length!==review.parentReview.length)throw new Error("Every historical foreign-supplier PO needs one disposition");
    verifyCreditCoverage(creditReviews,review);
    for(const r of parentReviews){
      const original=review.parentReview.find(p=>p.poId===r.poId);
      if(!original||!r.evidence.trim())throw new Error("Missing original parent review or evidence");
      if(r.action==="retain-proof"&&(original.status==="held"||r.voucherId!==original.parentVoucherId||r.receivableAccountId!==original.parentReceivableAccountId))throw new Error("Parent proof does not match unique immutable journal evidence");
      if(r.action==="hold"&&(r.voucherId!==null||r.receivableAccountId!==null))throw new Error("A held parent must not specify an accepted proof");
    }
    verifyCreditDispositions(creditReviews,review);
    const payload={version:"properties-phase2-review-v1",baselineDigest:baseline.digest,asOf:input.asOf,erpCompanyId:input.erpCompanyId,propertiesCompanyId:input.propertiesCompanyId,
      reviewerUserId:input.userId,mappings:mappings.mappings,parentReviews,creditReviews,evidenceDigests:review.evidenceDigests,
      holds:{supplierIds:mappings.heldSourceSupplierIds,parentPoIds:parentReviews.filter(r=>r.action==="hold").map(r=>r.poId),
        creditCompanyIds:creditReviews.filter(r=>r.action==="hold").map(r=>r.companyId),financialIssues:data.analysis.issues,
        duplicateIdentityCandidates:data.analysis.duplicateIdentityCandidates,futureVoucherIds:data.analysis.futureVoucherIds,
        missingSupplierIds:data.analysis.missingSupplierIds,closedCompanyIds:data.analysis.closedCompanyIds},
      financialPostingAuthorized:false as const,productionActivationAuthorized:false as const,requiresCutoverRecapture:true as const};
    return {digest:auditDigest(payload),data:payload};
  }catch(error){throw new TradingImportError(400,error instanceof Error?error.message:"Invalid Phase 2 review");}
}

type Phase2Baseline = Awaited<ReturnType<typeof capturePropertiesCutoverBaseline>>;
type CreditReviews = Phase2FreezeInput["creditReviews"];
type ReviewEvidence = Phase2Baseline["data"]["phase2Review"];
function verifyFreezeSource(baseline: Phase2Baseline,input: Phase2FreezeInput) {
  if(baseline.digest!==input.baselineDigest||baseline.data.erpCompanyId!==input.erpCompanyId||baseline.data.propertiesCompanyId!==input.propertiesCompanyId||baseline.data.asOf!==input.asOf)throw new TradingImportError(409,"Accounting evidence changed. Capture a new baseline.");

}
function verifyCreditCoverage(creditReviews: CreditReviews,review: ReviewEvidence){
    if(new Set(creditReviews.map(r=>r.companyId)).size!==creditReviews.length||creditReviews.length!==review.creditReview.length)throw new Error("Every former child needs one credit disposition");

}
function verifyCreditDispositions(creditReviews: CreditReviews,review: ReviewEvidence){
    for(const r of creditReviews){
      const original=review.creditReview.find(p=>p.companyId===r.companyId);
      if(!original||!r.evidence.trim())throw new Error("Missing original credit review or evidence");
      if(r.action==="retain-pair"&&(original.heldReasons.length||r.receivableAccountId!==original.originalParentReceivableAccountId||r.receivableAccountId===null))throw new Error("Credit disposition does not match the original account evidence");
      if(r.action==="hold"&&r.receivableAccountId!==null)throw new Error("A held credit pair must not specify an accepted account");
    }
}
