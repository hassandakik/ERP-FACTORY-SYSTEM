import { companies } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { eligibleDestinations, withinTrustedPair } from "./getTradingSetup";
import { TradingImportError } from "./containerTradingWorkbook";
import { collectCutoverDocuments } from "./collectCutoverDocuments";
import { collectCutoverCompanyControls, collectCutoverStockMovementEvidence } from "./collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "./analyzeCutoverEvidence";
import { buildSupplierBalanceProjection } from "./supplierCutoverProjection";
import {
  auditDigest, BASELINE_VERSION, validCutoverDate, validateSupplierMappings, type SupplierMapping,
} from "./cutoverAuditCore";

export type AuditInput = { propertiesCompanyId: number; erpCompanyId: number; asOf: string; userId: string; role: string };

/**
 * Complete-company audit requires Developer authority because old suppliers may have
 * postings in ANY company, including inactive companies. Ordinary pair review remains
 * available to Owners. Never widen scope from a client-provided company list.
 */
export async function withPropertiesCutoverAuditScope<T>(input: AuditInput, operation: (ids: number[]) => Promise<T>) {
  if (input.role !== "Developer") throw new TradingImportError(403, "Full historical audit requires Developer access across all companies");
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
  const documents = await collectCutoverDocuments(tx, { propertiesCompanyId, erpCompanyId, allCompanyIds: ids, relatedCompanyIds: related });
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
  for (const id of ids) controls.push(await collectCutoverCompanyControls(tx, id, asOf));
  const stockItemIds = [...new Set(documents.lines.map((row) => row.line.stockItemId))].sort((a, b) => a - b);
  const stockMovements = await collectCutoverStockMovementEvidence(tx, affected, stockItemIds);
  const analysis = analyzeCutoverEvidence({ documents, controls, propertiesCompanyId, erpCompanyId, asOf });
  const data = {
    schemaVersion: BASELINE_VERSION,
    propertiesCompanyId, erpCompanyId, asOf, topology, affectedCompanyIds: affected,
    // Current inventory is captured at the snapshot; accounting is as of the explicit date.
    inventoryBasis: "current-inventory-at-snapshot",
    ledgerBasis: "historical-usd-debit-positive",
    documents, controls, stockMovements, analysis,
    parentChangeProposal: {
      oldGlobalParentValue: documents.globalParentValue, newGlobalParentId: propertiesCompanyId,
      propertiesCurrentParentId: properties.parentCompanyId, erpCurrentParentId: erp.parentCompanyId,
      formerChildren: children.map((child) => ({ id: child.id, type: child.companyType, active: child.active })),
      // Review every child before reparenting; no existing opening balances are edited.
      manualApprovalRequired: true,
    },
    postingAuthorized: false,
  };
  return { digest: auditDigest(data), data };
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
