// Extracted from ./spMigrationFinalCutoverVerification.ts to keep that module under the source-size cap.
import { sql } from "drizzle-orm";
import { sqlArray } from "../../lib/sqlArray";
import { db } from "../../db";
import { getSourceContainerLines } from "./spMigrationRehearsalCharges";
import { getSpSupplierVoucherLinkGapCount } from "./spSupplierVoucherSync";
import { pn } from "./spMigrationRehearsalCommon";
import { numbersDiffer, type VerificationIssue } from "./spMigrationFinalCutoverPolicy";
import { firstRow, resultRows } from "../../lib/queryResult";
import {
  completedPairLinks,
  type VerificationArea,
} from "./spMigrationFinalCutoverVerificationVerifyContainersHelpers";
export {
  verifyHistoricalSales,
  type VerificationArea,
} from "./spMigrationFinalCutoverVerificationVerifyContainersHelpers";

export function addUnique(target: VerificationIssue[], issue: VerificationIssue): void {
  if (!target.some((existing) => existing.code === issue.code)) target.push(issue);
}

export async function verifyContainers(
  sourceId: number,
  targetId: number
): Promise<{
  blockers: VerificationIssue[];
  deltas: VerificationIssue[];
  area: VerificationArea;
  counts: Record<string, number>;
}> {
  const blockers: VerificationIssue[] = [];
  const deltas: VerificationIssue[] = [];
  const links = await completedPairLinks(sourceId, targetId, "containers", "sp_containers");
  const linkMap = new Map(links.map((row) => [pn(row.source_id), pn(row.target_id)]));
  const sourceResult = await db.execute(sql`
    SELECT c.*, s.legal_name AS source_supplier_name
    FROM containers c
    LEFT JOIN suppliers s ON s.id = c.supplier_id
    WHERE c.company_id = ${sourceId}
    ORDER BY c.id ASC
  `);
  const sourceContainers = resultRows(sourceResult);
  const missing = sourceContainers.filter((row) => !linkMap.has(pn(row.id)));
  if (missing.length) {
    deltas.push({
      code: "CONTAINER_COPY_DELTA",
      message: `${missing.length} source container(s) require migration.`,
      count: missing.length,
    });
  }

  let headerDrift = 0;
  let lineDrift = 0;
  let unresolvedSupplier = 0;
  let untrackedTargetLines = 0;
  let otwStateDrift = 0;
  const mismatchMessages: string[] = [];

  // Load every linked target row up front: one query per table instead of
  // several per container.
  const linked = sourceContainers
    .map((row) => ({ source: row, sourceId: pn(row.id), targetId: linkMap.get(pn(row.id)) }))
    .filter((entry): entry is { source: (typeof sourceContainers)[number]; sourceId: number; targetId: number } =>
      Boolean(entry.targetId)
    );
  const targetIds = linked.map((entry) => entry.targetId);
  const sourceIds = linked.map((entry) => entry.sourceId);
  const targetsById = new Map<number, Record<string, unknown>>();
  const posByContainer = new Map<number, Record<string, unknown>>();
  const targetLinesByContainer = new Map<number, number[]>();
  if (linked.length) {
    const targetsResult = await db.execute(sql`
      SELECT * FROM sp_containers WHERE company_id = ${targetId} AND id = ANY(${sqlArray(targetIds)})
    `);
    for (const row of resultRows(targetsResult)) targetsById.set(pn(row.id), row);
    // The latest purchase order per source container (highest id), as before.
    const poResult = await db.execute(sql`
      SELECT DISTINCT ON (container_id) container_id, id, po_number, items_total, freight
      FROM purchase_orders WHERE container_id = ANY(${sqlArray(sourceIds)})
      ORDER BY container_id, id DESC
    `);
    for (const row of resultRows(poResult)) posByContainer.set(pn(row.container_id), row);
    const linesResult = await db.execute(sql`
      SELECT id, container_id FROM sp_container_lines
      WHERE company_id = ${targetId} AND container_id = ANY(${sqlArray(targetIds)})
      ORDER BY id ASC
    `);
    for (const row of resultRows(linesResult)) {
      const containerId = pn(row.container_id);
      const ids = targetLinesByContainer.get(containerId) ?? [];
      ids.push(pn(row.id));
      targetLinesByContainer.set(containerId, ids);
    }
  }
  const allTargetLineIds = [...targetLinesByContainer.values()].flat();
  const trackedIds = new Set<number>();
  if (allTargetLineIds.length) {
    const trackedResult = await db.execute(sql`
      SELECT DISTINCT rr.row_id
      FROM sp_migration_run_rows rr
      JOIN sp_migration_rehearsal_runs r ON r.id = rr.run_id
      WHERE rr.table_name = 'sp_container_lines'
        AND r.source_company_id = ${sourceId}
        AND r.target_company_id = ${targetId}
        AND r.status <> 'rolled_back'
        AND rr.row_id = ANY(${sqlArray(allTargetLineIds)})
    `);
    for (const row of resultRows(trackedResult)) trackedIds.add(pn(row.row_id));
  }
  const voucherIds = [...targetsById.values()].map((row) => pn(row.goods_otw_voucher_id)).filter((id) => id > 0);
  const activeVoucherIds = new Set<number>();
  if (voucherIds.length) {
    const vouchersResult = await db.execute(sql`
      SELECT id FROM vouchers
      WHERE id = ANY(${sqlArray(voucherIds)}) AND company_id = ${targetId} AND deleted_at IS NULL
    `);
    for (const row of resultRows(vouchersResult)) activeVoucherIds.add(pn(row.id));
  }

  for (const { source: sourceContainer, sourceId: sourceContainerId, targetId: targetContainerId } of linked) {
    const target = targetsById.get(targetContainerId);
    if (!target) {
      headerDrift++;
      mismatchMessages.push(
        `Container ${sourceContainer.container_number}: provenance points to a missing target row.`
      );
      continue;
    }
    if (!target.supplier_id) unresolvedSupplier++;

    const po = posByContainer.get(sourceContainerId) ?? null;
    const expectedStatus = ["otw", "open"].includes(String(sourceContainer.status ?? "").toLowerCase())
      ? "open"
      : "offloaded";
    const expectedInvoice = String(po?.po_number ?? sourceContainer.container_number ?? `GC-${sourceContainerId}`);
    const expectedTotal = pn(po?.items_total ?? sourceContainer.items_total);
    const expectedFreight = pn(po?.freight);
    const drift =
      String(target.status) !== expectedStatus ||
      String(target.invoice_number) !== expectedInvoice ||
      String(target.invoice_date) !== String(sourceContainer.import_date) ||
      numbersDiffer(target.invoice_total_usd, expectedTotal, 0.01) ||
      numbersDiffer(target.freight_estimate_usd, expectedFreight, 0.01);
    if (drift) {
      headerDrift++;
      mismatchMessages.push(
        `Container ${sourceContainer.container_number}: target header/status differs from the source.`
      );
    }

    const sourceLines = await getSourceContainerLines(sourceContainer, po);
    const targetLineIds = targetLinesByContainer.get(targetContainerId) ?? [];
    const untracked = targetLineIds.filter((id: number) => !trackedIds.has(id));
    if (untracked.length) untrackedTargetLines += untracked.length;
    if (sourceLines.rows.length !== targetLineIds.length) {
      lineDrift++;
      mismatchMessages.push(
        `Container ${sourceContainer.container_number}: source has ${sourceLines.rows.length} line(s), target has ${targetLineIds.length}.`
      );
    }

    const voucherId = pn(target.goods_otw_voucher_id);
    if (expectedStatus === "open") {
      if (!voucherId || !activeVoucherIds.has(voucherId)) otwStateDrift++;
    } else if (voucherId && activeVoucherIds.has(voucherId)) {
      otwStateDrift++;
    }
  }

  if (unresolvedSupplier) {
    blockers.push({
      code: "UNRESOLVED_CONTAINER_SUPPLIER",
      message: `${unresolvedSupplier} migrated container(s) have no resolved supplier link.`,
      count: unresolvedSupplier,
    });
  }
  if (untrackedTargetLines) {
    blockers.push({
      code: "UNTRACKED_CONTAINER_LINES",
      message: `${untrackedTargetLines} target container line(s) are not migration-owned and cannot be rebuilt automatically.`,
      count: untrackedTargetLines,
    });
  }
  if (headerDrift) {
    deltas.push({
      code: "CONTAINER_HEADER_DELTA",
      message: `${headerDrift} container header(s) require final synchronization.`,
      count: headerDrift,
    });
  }
  if (lineDrift) {
    deltas.push({
      code: "CONTAINER_LINE_DELTA",
      message: `${lineDrift} container line set(s) require final rebuilding.`,
      count: lineDrift,
    });
  }
  if (otwStateDrift) {
    deltas.push({
      code: "CONTAINER_OTW_STATE_DELTA",
      message: `${otwStateDrift} container OTW accounting state(s) require final reconciliation.`,
      count: otwStateDrift,
    });
  }

  const supplierVoucherGaps = await getSpSupplierVoucherLinkGapCount(targetId);
  if (supplierVoucherGaps) {
    blockers.push({
      code: "SUPPLIER_VOUCHER_LINK_GAP",
      message: `${supplierVoucherGaps} migrated Goods-OTW voucher supplier link(s) remain inconsistent.`,
      count: supplierVoucherGaps,
    });
  }

  const counts = {
    sourceContainers: sourceContainers.length,
    linkedContainers: links.length,
    headerDrift,
    lineDrift,
    unresolvedSupplier,
    untrackedTargetLines,
    otwStateDrift,
    supplierVoucherGaps,
  };
  const status = blockers.length ? "FAIL" : deltas.length ? "WARN" : "PASS";
  return {
    blockers,
    deltas,
    counts,
    area: {
      area: "Containers and Goods-OTW",
      status,
      detail:
        `${links.length}/${sourceContainers.length} containers linked; ${headerDrift} header drift; ` +
        `${lineDrift} line drift; ${otwStateDrift} OTW-state drift.`,
      mismatches: mismatchMessages.slice(0, 50),
    },
  };
}
