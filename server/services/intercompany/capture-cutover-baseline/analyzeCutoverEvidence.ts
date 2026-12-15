import type { collectCutoverDocuments } from "./collectCutoverDocuments";
import type { collectCutoverCompanyControls } from "../payment-core/collectCutoverCompanyControls";
import { historicalParentLinks } from "../payment-core/cutoverAuditCore";
import { buildHistoricalOtwGroupPreflight } from "./historicalOtwGroupPreflight";
import { supplierEvidenceRow, type CutoverIssue } from "./cutoverSupplierEvidence";

type Documents = Awaited<ReturnType<typeof collectCutoverDocuments>>;
type Controls = Awaited<ReturnType<typeof collectCutoverCompanyControls>>;

/** Why a PO group's container is, or is not, an OTW conversion candidate. */
function containerScope(
  c: Documents["physical"][number] | undefined,
  containerId: number,
  pos: Documents["pos"],
  seen: {
    receiptContainers: Set<number>;
    soldContainers: Set<number>;
    linkedContainers: Set<number>;
    erpCompanyId: number;
  }
): string {
  if (!c) return "missing-container";
  if (c.deleted) return "deleted";
  if (c.companyId !== seen.erpCompanyId) return "other-owner";
  if (
    seen.receiptContainers.has(containerId) ||
    seen.soldContainers.has(containerId) ||
    c.offloadDate ||
    c.status !== "OTW"
  )
    return "history-only";
  if (seen.linkedContainers.has(containerId)) return "already-linked";
  return pos.some((po) => po.companyId !== seen.erpCompanyId || po.status !== "Open")
    ? "mixed-or-closed-po"
    : "otw-review";
}

export function analyzeCutoverEvidence(input: {
  documents: Documents;
  controls: Controls[];
  propertiesCompanyId: number;
  erpCompanyId: number;
  asOf: string;
}) {
  const { documents: d, controls, propertiesCompanyId, erpCompanyId, asOf } = input;
  const source = d.supplierMasters.filter((s) => s.companyId === erpCompanyId);
  const target = d.supplierMasters.filter((s) => s.companyId === propertiesCompanyId);
  const internalSupplierIds = d.policies
    .flatMap((policy) =>
      policy.destinationCompanyId === erpCompanyId && policy.destinationSupplierId !== null
        ? [policy.destinationSupplierId]
        : []
    )
    .sort((a, b) => a - b);
  const voucherById = new Map(d.voucherRows.map((v) => [v.id, v]));
  const tagged = new Map<number, typeof d.entries>();
  for (const line of d.entries) {
    if (line.supplierId === null) continue;
    const rows = tagged.get(line.supplierId) ?? [];
    rows.push(line);
    tagged.set(line.supplierId, rows);
  }
  const issues: CutoverIssue[] = [];
  const evidence = { voucherById, asOf, issues, controls, tagged, target, erpCompanyId };
  const supplierRows = [...source, ...target].map((supplier) => supplierEvidenceRow(evidence, supplier));
  const parentLinks = historicalParentLinks(d.pos, d.parentMarkers, d.voucherRows);
  const receiptContainers = new Set(d.receipts.map((receipt) => receipt.containerId));
  const soldContainers = new Set(d.sales.map((sale) => sale.containerId));
  const linkedContainers = new Set(d.trades.map((trade) => trade.physicalContainerId));
  const physical = new Map(d.physical.map((c) => [c.id, c]));
  const poGroups = new Map<number, typeof d.pos>();
  for (const po of d.pos) {
    const group = poGroups.get(po.containerId) ?? [];
    group.push(po);
    poGroups.set(po.containerId, group);
  }
  const containers = [...poGroups]
    .filter(([, pos]) => pos.some((po) => po.companyId === erpCompanyId))
    .map(([containerId, pos]) => {
      const c = physical.get(containerId);
      const reason = containerScope(c, containerId, pos, {
        receiptContainers,
        soldContainers,
        linkedContainers,
        erpCompanyId,
      });
      return { containerId, containerNumber: c?.containerNumber ?? null, poIds: pos.map((po) => po.id), scope: reason };
    })
    .sort((a, b) => a.containerId - b.containerId);

  // Same company-scoped posting identity in multiple vouchers is a review candidate,
  // never a license to drop a second line based on name, date or amount.
  const markerGroups = new Map<string, typeof d.postingMarkers>();
  for (const marker of d.postingMarkers) {
    const key = marker.companyId + ":" + marker.sourceType + ":" + marker.sourceId;
    const group = markerGroups.get(key) ?? [];
    group.push(marker);
    markerGroups.set(key, group);
  }
  const duplicateIdentityCandidates = [...markerGroups]
    .filter(([, group]) => new Set(group.map((m) => m.voucherId)).size > 1)
    .map(([identity, markers]) => ({ identity, markers }))
    .sort((a, b) => a.identity.localeCompare(b.identity));
  const futureVoucherIds = d.voucherRows
    .filter((v) => !v.deletedAt && !v.optional && (v.effectiveDate ?? v.voucherDate) > asOf)
    .map((v) => v.id);
  const knownSupplierIds = new Set(d.supplierMasters.map((s) => s.id));
  const missingSupplierIds = [
    ...new Set(
      d.pos
        .filter((po) => po.companyId === erpCompanyId && !knownSupplierIds.has(po.supplierId))
        .map((po) => po.supplierId)
    ),
  ].sort((a, b) => a - b);
  const closed = controls
    .filter((c) =>
      c.closedPeriods.some((p) => p.status === "CLOSED" && p.periodStartDate <= asOf && p.periodEndDate >= asOf)
    )
    .map((c) => c.companyId);
  return {
    supplierRows,
    internalSupplierIds,
    parentLinks,
    containers,
    duplicateIdentityCandidates,
    futureVoucherIds,
    missingSupplierIds,
    historicalOtwGroupPreflight: buildHistoricalOtwGroupPreflight(d, erpCompanyId, asOf, parentLinks),
    closedCompanyIds: closed,
    issues,
    reviewRequired: [
      "External document and supplier identity verification, payment allocation, duplicate disposition and clearing account approval",
      "Legacy parent journals lacking durable identity; confirm original owners before any cutover",
      "Current group net position and consolidation report reconciliation against captured ledger inputs",
      "Backup, independent disposable database rehearsal and separate posting approval",
    ],
    postingAuthorized: false,
  };
}
