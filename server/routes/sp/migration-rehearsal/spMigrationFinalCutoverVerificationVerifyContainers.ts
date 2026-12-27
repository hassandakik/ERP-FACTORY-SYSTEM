// Extracted from ./spMigrationFinalCutoverVerification.ts to keep that module under the source-size cap.
import { sql } from "drizzle-orm";
import { loadLinkedContainerRows } from "./spMigrationFinalCutoverVerificationContainerRows";
import { db } from "../../../db";
import { getSourceContainerLines } from "./spMigrationRehearsalCharges";
import { getSpSupplierVoucherLinkGapCount } from "../../../services/sp/migration-rehearsal/spSupplierVoucherSync";
import { pn } from "./spMigrationRehearsalCommon";
import {
  numbersDiffer,
  type VerificationIssue,
} from "../../../services/sp/migration-rehearsal/spMigrationFinalCutoverPolicy";
import { resultRows } from "../../../lib/queryResult";
import {
  completedPairLinks,
  type VerificationArea,
} from "./spMigrationFinalCutoverVerificationVerifyContainersHelpers";
import { defined } from "@shared/defined";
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

  const { targetsById, posByContainer, targetLinesByContainer, trackedIds, activeVoucherIds } =
    await loadLinkedContainerRows(sourceId, targetId, sourceContainers, linkMap);

  for (const sourceContainer of sourceContainers) {
    const sourceContainerId = pn(sourceContainer.id);
    const targetContainerId = linkMap.get(sourceContainerId);
    if (!targetContainerId) continue;
    const target = targetsById.get(targetContainerId);
    if (!target) {
      headerDrift++;
      mismatchMessages.push(
        `Container ${sourceContainer.container_number}: provenance points to a missing target row.`
      );
      continue;
    }
    const applyTargetSupplierId = () => {
      if (!target.supplier_id) unresolvedSupplier++;
    };
    applyTargetSupplierId();

    const po = posByContainer.get(sourceContainerId) ?? null;
    const assessExpectedStatus = () => {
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
      return { drift, expectedStatus };
    };
    const { drift, expectedStatus } = assessExpectedStatus();
    if (drift) {
      headerDrift++;
      mismatchMessages.push(
        `Container ${sourceContainer.container_number}: target header/status differs from the source.`
      );
    }
    const sourceLines = await getSourceContainerLines(sourceContainer, po);
    const targetLineIds = defined(targetLinesByContainer.get(targetContainerId), "target container line ids");
    const untracked = targetLineIds.filter((id: number) => !trackedIds.has(id));
    const applyUntracked = () => {
      if (untracked.length) untrackedTargetLines += untracked.length;
    };
    applyUntracked();
    if (sourceLines.rows.length !== targetLineIds.length) {
      lineDrift++;
      mismatchMessages.push(
        `Container ${sourceContainer.container_number}: source has ${sourceLines.rows.length} line(s), target has ${targetLineIds.length}.`
      );
    }
    const voucherId = pn(target.goods_otw_voucher_id);
    const applyExpectedOpen = () => {
      if (expectedStatus === "open") {
        if (!voucherId) otwStateDrift++;
        else if (!activeVoucherIds.has(voucherId)) otwStateDrift++;
      } else if (voucherId) {
        if (activeVoucherIds.has(voucherId)) otwStateDrift++;
      }
    };
    applyExpectedOpen();
  }

  collectSupplierBlockers(unresolvedSupplier, blockers, untrackedTargetLines);
  collectHeaderDrift(headerDrift, deltas, lineDrift, otwStateDrift);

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

function collectHeaderDrift(
  headerDrift: number,
  deltas: VerificationIssue[],
  lineDrift: number,
  otwStateDrift: number
) {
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
}

function collectSupplierBlockers(
  unresolvedSupplier: number,
  blockers: VerificationIssue[],
  untrackedTargetLines: number
) {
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
}
