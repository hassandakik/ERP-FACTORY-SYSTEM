import { and, eq, gt, inArray, like, or, sql } from "drizzle-orm";
import { accountingPostingRequests, containers, purchaseOrders, vouchers, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { boundedEvidence, MAX_EVIDENCE_ROWS } from "../payment-core/cutoverAuditCore";
import { collectAuditPartitions } from "../payment-core/collectAuditPartitions";
import type { CutoverDocumentScope } from "./collectCutoverContainers";

const limit = MAX_EVIDENCE_ROWS + 1;

/**
 * Markers are durable identities, not guesses based on document names. Captures old parent
 * markers even when that parent is no longer the current hierarchy parent.
 */
export async function collectParentMarkers(
  tx: DbTransaction,
  allCompanyIds: number[],
  pos: { companyId: number; poNumber: string }[]
) {
  const parentMarkers = boundedEvidence(
    await tx
      .select()
      .from(accountingPostingRequests)
      .where(
        and(
          inArray(accountingPostingRequests.companyId, allCompanyIds),
          eq(accountingPostingRequests.sourceType, "po-import"),
          like(accountingPostingRequests.sourceId, "%:parent-intercompany")
        )
      )
      .orderBy(accountingPostingRequests.id)
      .limit(limit),
    "parent PO markers"
  );
  const poKeys = new Set(pos.map((po) => `${po.companyId}:${po.poNumber}:parent-intercompany`));
  const relevantMarkers = parentMarkers.filter((marker) => poKeys.has(marker.sourceId));
  const parentVoucherIds = relevantMarkers.map((marker) => marker.voucherId);
  if (parentVoucherIds.length > 20000) throw new Error("Parent voucher audit requires partitioned evidence");
  return { relevantMarkers, parentVoucherIds };
}

/** The accounts and vouchers that already tie a voucher to the audited companies. */
interface VoucherTies {
  erpCompanyId: number;
  supplierIds: number[];
  creditAccountIds: number[];
  parentVoucherIds: number[];
}

/**
 * Exact legacy parent number candidates, even if their supplier or credit-account lines no longer
 * match. The planner will reject ambiguity. The prefix tests are implied by the match: they keep
 * the order-by-order comparison to the few vouchers that can have such a number.
 */
function legacyParentNumberCandidate(erpCompanyId: number, relevantPos: CutoverDocumentScope["relevantPos"]) {
  return and(
    eq(vouchers.companyId, erpCompanyId),
    or(like(vouchers.voucherNumber, "IC-%"), like(vouchers.voucherNumber, "INTERCO-%")),
    sql`EXISTS (
    SELECT 1 FROM ${purchaseOrders} AS audit_parent_po
    WHERE audit_parent_po.id IN (${relevantPos}) AND audit_parent_po.company_id <> ${erpCompanyId}
      AND (left(${vouchers.voucherNumber},length(concat('IC-',audit_parent_po.company_id,'-',audit_parent_po.po_number,'-')))=concat('IC-',audit_parent_po.company_id,'-',audit_parent_po.po_number,'-')
        OR left(${vouchers.voucherNumber},length(concat('IC-',audit_parent_po.po_number,'-')))=concat('IC-',audit_parent_po.po_number,'-')
        OR left(${vouchers.voucherNumber},length(concat('INTERCO-PARENT-',audit_parent_po.po_number,'-')))=concat('INTERCO-PARENT-',audit_parent_po.po_number,'-')
        OR left(${vouchers.voucherNumber},length(concat('INTERCO-',audit_parent_po.po_number,'-')))=concat('INTERCO-',audit_parent_po.po_number,'-'))
  )`
  );
}

/** Vouchers posted by the orders and containers themselves. */
function documentVouchers(tx: DbTransaction, scope: CutoverDocumentScope) {
  const { allCompanyIds, relevantPos, relevantContainerIds } = scope;
  const poVoucherIds = tx
    .select({ id: purchaseOrders.voucherId })
    .from(purchaseOrders)
    .where(inArray(purchaseOrders.id, relevantPos));
  // Exact PO GIT journal numbers and durable posting identities are included
  // even when their entries do not tag a supplier or intercompany account.
  const gitMarkers = tx
    .select({ id: accountingPostingRequests.voucherId })
    .from(accountingPostingRequests)
    .where(
      and(
        inArray(accountingPostingRequests.companyId, allCompanyIds),
        eq(accountingPostingRequests.sourceType, "perpetual-po-git"),
        sql`EXISTS (SELECT 1 FROM ${purchaseOrders} AS audit_git_po
        WHERE audit_git_po.id IN (${relevantPos}) AND audit_git_po.company_id = ${accountingPostingRequests.companyId}
          AND ${accountingPostingRequests.sourceId} = audit_git_po.id::text)`
      )
    );
  const relevantGitVoucher = sql`(${vouchers.voucherNumber} LIKE 'GIT-PO-%' AND EXISTS (SELECT 1 FROM ${purchaseOrders} AS audit_po
    WHERE audit_po.id IN (${relevantPos}) AND audit_po.company_id = ${vouchers.companyId}
      AND ${vouchers.voucherNumber} = concat('GIT-PO-',audit_po.id)))`;
  const relevantStockIn = sql`(${vouchers.voucherNumber} LIKE 'STOCK-IN-%' AND EXISTS (SELECT 1 FROM ${containers} AS audit_container
    WHERE audit_container.id IN (${relevantContainerIds}) AND audit_container.company_id = ${vouchers.companyId}
      AND (${vouchers.voucherNumber} = concat('STOCK-IN-',audit_container.id)
        OR ${vouchers.voucherNumber} LIKE concat('STOCK-IN-',audit_container.id,'-%'))))`;
  return or(inArray(vouchers.id, poVoucherIds), relevantGitVoucher, relevantStockIn, inArray(vouchers.id, gitMarkers));
}

/** The vouchers tied to the audit by an order, container, account, supplier or durable marker. */
function selectedVouchers(tx: DbTransaction, scope: CutoverDocumentScope, ties: VoucherTies) {
  const { allCompanyIds, relevantPos } = scope;
  const { erpCompanyId, supplierIds, creditAccountIds: ids, parentVoucherIds } = ties;
  const taggedVoucherIds = tx
    .select({ id: voucherEntries.voucherId })
    .from(voucherEntries)
    .where(
      and(
        inArray(voucherEntries.companyId, allCompanyIds),
        or(
          supplierIds.length ? inArray(voucherEntries.supplierId, supplierIds) : sql`false`,
          ids.length ? inArray(voucherEntries.ledgerAccountId, ids) : sql`false`
        )
      )
    );
  return and(
    inArray(vouchers.companyId, allCompanyIds),
    or(
      legacyParentNumberCandidate(erpCompanyId, relevantPos),
      inArray(vouchers.id, taggedVoucherIds),
      documentVouchers(tx, scope),
      parentVoucherIds.length ? inArray(vouchers.id, parentVoucherIds) : sql`false`
    )
  );
}

/** One array parameter, however many IDs there are. */
const idArray = (ids: number[]) => sql`${`{${ids.join(",")}}`}::int[]`;

/**
 * Preserve originals, reversals and complete mixed journal/payment counterpart lines. The selection
 * compares voucher numbers with every order, so it is read once and its IDs find the reversals.
 */
async function withReversals(
  tx: DbTransaction,
  allCompanyIds: number[],
  selection: ReturnType<typeof selectedVouchers>
) {
  const selected = await tx
    .select({ id: vouchers.id, reversalOfVoucherId: vouchers.reversalOfVoucherId })
    .from(vouchers)
    .where(selection)
    .orderBy(vouchers.id)
    .limit(limit);
  boundedEvidence(selected, "vouchers");
  const selectedIds = idArray(selected.map((voucher) => voucher.id));
  const reversedIds = idArray(selected.flatMap((voucher) => voucher.reversalOfVoucherId ?? []));
  return and(
    inArray(vouchers.companyId, allCompanyIds),
    sql`(${vouchers.id} = ANY(${selectedIds}) OR ${vouchers.reversalOfVoucherId} = ANY(${selectedIds})
      OR ${vouchers.id} = ANY(${reversedIds}))`
  );
}

/** The selected vouchers with every line and posting identity. */
export async function collectVoucherEvidence(tx: DbTransaction, scope: CutoverDocumentScope, ties: VoucherTies) {
  const { allCompanyIds } = scope;
  const voucherRows = boundedEvidence(
    await tx
      .select()
      .from(vouchers)
      .where(await withReversals(tx, allCompanyIds, selectedVouchers(tx, scope, ties)))
      .orderBy(vouchers.id)
      .limit(limit),
    "vouchers"
  );
  // Materialize the already verified voucher IDs once on this same snapshot.
  // Do not rerun the expensive correlated historical selection for each page.
  const allVoucherIds = voucherRows.map((v) => v.id);
  const entries = await collectAuditPartitions(
    "voucher entries",
    (after, size) =>
      tx
        .select()
        .from(voucherEntries)
        .where(
          and(
            inArray(voucherEntries.companyId, allCompanyIds),
            inArray(voucherEntries.voucherId, allVoucherIds),
            gt(voucherEntries.id, after)
          )
        )
        .orderBy(voucherEntries.id)
        .limit(size),
    (row) => row.id,
    MAX_EVIDENCE_ROWS
  );
  const postingMarkers = await collectAuditPartitions(
    "voucher identities",
    (after, size) =>
      tx
        .select()
        .from(accountingPostingRequests)
        .where(
          and(
            inArray(accountingPostingRequests.companyId, allCompanyIds),
            inArray(accountingPostingRequests.voucherId, allVoucherIds),
            gt(accountingPostingRequests.id, after)
          )
        )
        .orderBy(accountingPostingRequests.id)
        .limit(size),
    (row) => row.id,
    MAX_EVIDENCE_ROWS
  );
  return { voucherRows, entries, postingMarkers };
}
