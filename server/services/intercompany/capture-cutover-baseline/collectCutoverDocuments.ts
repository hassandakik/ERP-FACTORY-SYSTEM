import { and, eq, gt, inArray, like, or, sql } from "drizzle-orm";
import {
  accountingPostingRequests,
  companySettings,
  containerCharges,
  containerDocuments,
  containerFreight,
  containerFreightPayments,
  containerSales,
  containerOffloadItems,
  containerOffloads,
  containers,
  intercompanyAccountLinks,
  interCompanyTransfers,
  intercompanyPosConfigs,
  intercompanyRelationshipPolicies,
  intercompanyTrades,
  intercompanyTradeSourcePos,
  intercompanyTradeLineLinks,
  intercompanyDestinationReceipts,
  intercompanyContainerPayments,
  intercompanyPaymentAllocations,
  ledgerAccounts,
  poLineItems,
  purchaseOrders,
  stockItems,
  stockGroups,
  stockCategories,
  stockItemCodeAliases,
  systemSettings,
  vouchers,
  voucherEntries,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { boundedEvidence, MAX_EVIDENCE_ROWS } from "../payment-core/cutoverAuditCore";
import { collectAuditPartitions } from "../payment-core/collectAuditPartitions";
import { getInventoryCutover } from "../../accounting/perpetualInventory/cutover";

const limit = MAX_EVIDENCE_ROWS + 1;

/** The transaction and all company IDs are established by the authenticated audit entry point. */
export async function collectCutoverDocuments(
  tx: DbTransaction,
  input: { erpCompanyId: number; propertiesCompanyId: number; allCompanyIds: number[]; relatedCompanyIds: number[] }
) {
  const { erpCompanyId, propertiesCompanyId, allCompanyIds, relatedCompanyIds } = input;
  const pair = [erpCompanyId, propertiesCompanyId];
  const supplierMasters = boundedEvidence(await tx.select({
    id: companyScopedSuppliers.id, companyId: companyScopedSuppliers.companyId, code: companyScopedSuppliers.code,
    name: companyScopedSuppliers.legalName, taxId: companyScopedSuppliers.taxId, active: companyScopedSuppliers.active,
    deleted: sql<boolean>`${companyScopedSuppliers.deletedAt} IS NOT NULL`,
    openingAmount: companyScopedSuppliers.openingBalance,
    openingSide: sql<string | null>`${companyScopedSuppliers}."opening_balance_side"`,
    openingNativeAmount: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_native_amount'`,
    openingHistoricalRate: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_historical_rate'`,
    openingBaseAmount: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_base_amount'`,
    openingCurrency: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_currency'`,
    createdAt: companyScopedSuppliers.createdAt,
    masterEvidence: sql<unknown>`to_jsonb(${companyScopedSuppliers})`,
  }).from(companyScopedSuppliers).where(inArray(companyScopedSuppliers.companyId, relatedCompanyIds)).orderBy(companyScopedSuppliers.id).limit(limit), "supplier masters");
  const supplierIds = supplierMasters.filter(s => pair.includes(s.companyId)).map((s) => s.id);
  if (supplierIds.length > 4000) throw new Error("Supplier audit requires partitioned evidence; no partial manifest returned");
  const supplierRefs = supplierIds.length ? inArray(purchaseOrders.supplierId, supplierIds) : sql`false`;
  // Include former children and all POs referencing either supplier master, even offloaded and sold.
  const pos = boundedEvidence(await tx.select().from(purchaseOrders)
    .where(and(inArray(purchaseOrders.companyId, allCompanyIds), or(inArray(purchaseOrders.companyId, relatedCompanyIds), supplierRefs)))
    .orderBy(purchaseOrders.id).limit(limit), "purchase orders");
  // Use subqueries to avoid expanding thousands of IDs into parameters.
  const relevantPos = tx.select({ id: purchaseOrders.id }).from(purchaseOrders)
    .where(and(inArray(purchaseOrders.companyId, allCompanyIds), or(inArray(purchaseOrders.companyId, relatedCompanyIds), supplierRefs)));
  const relevantContainerIds = tx.select({ id: purchaseOrders.containerId }).from(purchaseOrders)
    .where(inArray(purchaseOrders.id, relevantPos));
  const physical = boundedEvidence(await tx.select({
    id: containers.id, companyId: containers.companyId, containerNumber: containers.containerNumber, supplierId: containers.supplierId,
    status: containers.status, importDate: containers.importDate, offloadDate: containers.offloadDate,
    itemsTotal: containers.itemsTotal, chargesTotal: containers.chargesTotal, grandTotal: containers.grandTotal,
    deleted: sql<boolean>`${containers}."deleted_at" IS NOT NULL`,
  }).from(containers).where(and(inArray(containers.companyId, allCompanyIds), inArray(containers.id, relevantContainerIds))).orderBy(containers.id).limit(limit), "containers");
  const lines = await collectAuditPartitions("PO lines", (after, size) => tx.select({
    line: poLineItems, stockCode: stockItems.code, stockCompanyId: stockItems.companyId,
    stockName: stockItems.name, stockUom: stockItems.uom, stockActive: stockItems.active, stockDeletedAt: stockItems.deletedAt,
  }).from(poLineItems).leftJoin(stockItems, eq(stockItems.id, poLineItems.stockItemId))
    .where(and(inArray(poLineItems.poId, relevantPos), gt(poLineItems.id, after))).orderBy(poLineItems.id).limit(size), (row) => row.line.id);
  const stockCatalog = boundedEvidence(await tx.select({
    id: stockItems.id, companyId: stockItems.companyId, code: stockItems.code, name: stockItems.name,
    uom: stockItems.uom, active: stockItems.active, deletedAt: stockItems.deletedAt, stockGroupId: stockItems.stockGroupId, categoryId: stockItems.categoryId,
  }).from(stockItems).where(inArray(stockItems.companyId, relatedCompanyIds)).orderBy(stockItems.id).limit(limit), "stock identity catalog");
  const stockGroupCatalog = boundedEvidence(await tx.select({
    id: stockGroups.id, companyId: stockGroups.companyId, code: stockGroups.code, name: stockGroups.name,
    active: stockGroups.active, deletedAt: stockGroups.deletedAt,
  }).from(stockGroups).where(inArray(stockGroups.companyId, relatedCompanyIds)).orderBy(stockGroups.id).limit(limit), "stock identity groups");
  const stockCategoryCatalog = boundedEvidence(await tx.select({
    id: stockCategories.id, companyId: stockCategories.companyId, name: stockCategories.name, active: stockCategories.active,
  }).from(stockCategories).where(inArray(stockCategories.companyId, relatedCompanyIds)).orderBy(stockCategories.id).limit(limit), "stock identity categories");
  const stockAliases = boundedEvidence(await tx.select({
    id: stockItemCodeAliases.id, companyId: stockItemCodeAliases.companyId, stockItemId: stockItemCodeAliases.stockItemId, aliasCode: stockItemCodeAliases.aliasCode,
  }).from(stockItemCodeAliases).where(inArray(stockItemCodeAliases.companyId, relatedCompanyIds)).orderBy(stockItemCodeAliases.id).limit(limit), "stock identity aliases");
  const charges = boundedEvidence(await tx.select().from(containerCharges)
    .where(inArray(containerCharges.containerId, relevantContainerIds)).orderBy(containerCharges.id).limit(limit), "container charges");
  const attachedDocuments = boundedEvidence(await tx.select({
    id: containerDocuments.id, companyId: containerDocuments.companyId, containerId: containerDocuments.containerId,
    docTypeId: containerDocuments.docTypeId, fileName: containerDocuments.fileName,
  }).from(containerDocuments).where(and(inArray(containerDocuments.companyId, allCompanyIds), inArray(containerDocuments.containerId, relevantContainerIds))).orderBy(containerDocuments.id).limit(limit), "attached documents");
  const freight = boundedEvidence(await tx.select().from(containerFreight).where(and(inArray(containerFreight.companyId, allCompanyIds), inArray(containerFreight.containerId, relevantContainerIds))).orderBy(containerFreight.id).limit(limit), "freight invoices");
  const freightIds = tx.select({ id: containerFreight.id }).from(containerFreight).where(and(inArray(containerFreight.companyId, allCompanyIds), inArray(containerFreight.containerId, relevantContainerIds)));
  const freightPayments = boundedEvidence(await tx.select().from(containerFreightPayments).where(and(inArray(containerFreightPayments.companyId, allCompanyIds), or(inArray(containerFreightPayments.containerId, relevantContainerIds), inArray(containerFreightPayments.containerFreightId, freightIds)))).orderBy(containerFreightPayments.id).limit(limit), "freight payments");
  const sales = boundedEvidence(await tx.select().from(containerSales).where(and(inArray(containerSales.companyId, allCompanyIds), inArray(containerSales.containerId, relevantContainerIds))).orderBy(containerSales.id).limit(limit), "container sales");
  const receipts = boundedEvidence(await tx.select().from(containerOffloads)
    .where(inArray(containerOffloads.containerId, relevantContainerIds)).orderBy(containerOffloads.id).limit(limit), "offloads");
  const receiptIds = tx.select({ id: containerOffloads.id }).from(containerOffloads).where(inArray(containerOffloads.containerId, relevantContainerIds));
  const receiptLines = await collectAuditPartitions("offload lines", (after, size) => tx.select().from(containerOffloadItems)
    .where(and(inArray(containerOffloadItems.offloadId, receiptIds), gt(containerOffloadItems.id, after)))
    .orderBy(containerOffloadItems.id).limit(size), (row) => row.id, MAX_EVIDENCE_ROWS);
  const relatedPair = or(inArray(intercompanyTrades.sourceCompanyId, relatedCompanyIds), inArray(intercompanyTrades.destinationCompanyId, relatedCompanyIds),
    inArray(intercompanyTrades.physicalContainerId, relevantContainerIds));
  const trades = boundedEvidence(await tx.select().from(intercompanyTrades).where(relatedPair).orderBy(intercompanyTrades.id).limit(limit), "linked trades");
  const relevantTradeIds = tx.select({ id: intercompanyTrades.id }).from(intercompanyTrades).where(relatedPair);
  const tradeSourcePos = boundedEvidence(await tx.select().from(intercompanyTradeSourcePos).where(inArray(intercompanyTradeSourcePos.tradeId, relevantTradeIds)).orderBy(intercompanyTradeSourcePos.id).limit(limit), "linked source POs");
  const tradeLineLinks = boundedEvidence(await tx.select().from(intercompanyTradeLineLinks).where(inArray(intercompanyTradeLineLinks.tradeId, relevantTradeIds)).orderBy(intercompanyTradeLineLinks.id).limit(limit), "linked PO lines");
  const tradeReceipts = boundedEvidence(await tx.select().from(intercompanyDestinationReceipts).where(inArray(intercompanyDestinationReceipts.tradeId, relevantTradeIds)).orderBy(intercompanyDestinationReceipts.id).limit(limit), "linked receipts");
  const paymentScope = or(inArray(intercompanyContainerPayments.sourceCompanyId, relatedCompanyIds), inArray(intercompanyContainerPayments.destinationCompanyId, relatedCompanyIds));
  const payments = boundedEvidence(await tx.select().from(intercompanyContainerPayments).where(paymentScope).orderBy(intercompanyContainerPayments.id).limit(limit), "linked payments");
  const relevantPaymentIds = tx.select({ id: intercompanyContainerPayments.id }).from(intercompanyContainerPayments).where(paymentScope);
  const allocations = boundedEvidence(await tx.select().from(intercompanyPaymentAllocations).where(or(inArray(intercompanyPaymentAllocations.paymentId, relevantPaymentIds), inArray(intercompanyPaymentAllocations.tradeId, relevantTradeIds))).orderBy(intercompanyPaymentAllocations.id).limit(limit), "payment allocations");

  const settings = await tx.select({
    companyId: companySettings.companyId, parentCreditAccountId: companySettings.parentCreditAccountId,
    netPositionAdjustment: companySettings.netPositionAdjustment,
  }).from(companySettings).where(inArray(companySettings.companyId, allCompanyIds)).orderBy(companySettings.companyId);
  const [globalParent] = await tx.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, "parentCompanyId"));
  const links = boundedEvidence(await tx.select().from(intercompanyAccountLinks)
    .where(or(inArray(intercompanyAccountLinks.sourceCompanyId, relatedCompanyIds), inArray(intercompanyAccountLinks.destCompanyId, relatedCompanyIds)))
    .orderBy(intercompanyAccountLinks.id).limit(limit), "intercompany links");
  const posConfigs = await tx.select().from(intercompanyPosConfigs)
    .where(or(inArray(intercompanyPosConfigs.sourceCompanyId, relatedCompanyIds), inArray(intercompanyPosConfigs.destCompanyId, relatedCompanyIds))).orderBy(intercompanyPosConfigs.id);
  const transfers = boundedEvidence(await tx.select().from(interCompanyTransfers)
    .where(or(inArray(interCompanyTransfers.fromCompanyId, relatedCompanyIds), inArray(interCompanyTransfers.toCompanyId, relatedCompanyIds)))
    .orderBy(interCompanyTransfers.id).limit(limit), "intercompany transfers");
  const policies = await tx.select().from(intercompanyRelationshipPolicies)
    .where(or(inArray(intercompanyRelationshipPolicies.sourceCompanyId, relatedCompanyIds), inArray(intercompanyRelationshipPolicies.destinationCompanyId, relatedCompanyIds))).orderBy(intercompanyRelationshipPolicies.id);
  const ledgerMasters = boundedEvidence(await tx.select({
    id: ledgerAccounts.id, companyId: ledgerAccounts.companyId, code: ledgerAccounts.code, name: ledgerAccounts.name,
    accountType: ledgerAccounts.accountType, openingBalance: ledgerAccounts.openingBalance, openingBalanceSide: ledgerAccounts.openingBalanceSide,
    deletedAt: ledgerAccounts.deletedAt, active: ledgerAccounts.active,
    openingCurrency: ledgerAccounts.openingBalanceCurrency, openingNativeAmount: ledgerAccounts.openingBalanceNativeAmount,
    openingHistoricalRate: ledgerAccounts.openingBalanceHistoricalRate, openingBaseAmount: ledgerAccounts.openingBalanceBaseAmount,
  }).from(ledgerAccounts).where(inArray(ledgerAccounts.companyId, relatedCompanyIds)).orderBy(ledgerAccounts.id).limit(limit), "ledger accounts");

  // Markers are durable identities, not guesses based on document names. Capture old parent
  // markers even when that parent is no longer the current hierarchy parent.
  const parentMarkers = boundedEvidence(await tx.select().from(accountingPostingRequests)
    .where(and(inArray(accountingPostingRequests.companyId, allCompanyIds), eq(accountingPostingRequests.sourceType, "po-import"), like(accountingPostingRequests.sourceId, "%:parent-intercompany")))
    .orderBy(accountingPostingRequests.id).limit(limit), "parent PO markers");
  const poKeys = new Set(pos.map((po) => `${po.companyId}:${po.poNumber}:parent-intercompany`));
  const relevantMarkers = parentMarkers.filter((marker) => poKeys.has(marker.sourceId));
  const parentVoucherIds = relevantMarkers.map((marker) => marker.voucherId);
  if (parentVoucherIds.length > 20000) throw new Error("Parent voucher audit requires partitioned evidence");

  const creditAccountIds = new Set<number>();
  for (const l of links) { creditAccountIds.add(l.sourceLedgerAccountId); creditAccountIds.add(l.destLedgerAccountId); }
  for (const l of posConfigs) { creditAccountIds.add(l.sourceIntercoAccountId); creditAccountIds.add(l.destIntercoAccountId); }
  for (const l of transfers) { creditAccountIds.add(l.fromLedgerAccountId); creditAccountIds.add(l.toLedgerAccountId); }
  for (const s of settings) if (s.parentCreditAccountId !== null) creditAccountIds.add(s.parentCreditAccountId);
  for (const l of ledgerMasters) {
    // Name is discovery evidence only; never identifies a verified account mapping.
    if (/intercompany|credit/i.test(l.accountType + " " + l.name)) creditAccountIds.add(l.id);
  }
  for (const p of policies) for (const id of [p.sourceReceivableAccountId, p.destinationPayableAccountId]) if (id) creditAccountIds.add(id);
  if (creditAccountIds.size > 10000) throw new Error("Credit account audit requires partitioned evidence");
  const ids = [...creditAccountIds].sort((a, b) => a - b);
  const taggedVoucherIds = tx.select({ id: voucherEntries.voucherId }).from(voucherEntries)
    .where(and(inArray(voucherEntries.companyId, allCompanyIds), or(
      supplierIds.length ? inArray(voucherEntries.supplierId, supplierIds) : sql`false`,
      ids.length ? inArray(voucherEntries.ledgerAccountId, ids) : sql`false`
    )));
  const poVoucherIds = tx.select({ id: purchaseOrders.voucherId }).from(purchaseOrders).where(inArray(purchaseOrders.id, relevantPos));
  // Exact PO GIT journal numbers and durable posting identities are included
  // even when their entries do not tag a supplier or intercompany account.
  const gitMarkers = tx.select({ id: accountingPostingRequests.voucherId }).from(accountingPostingRequests)
    .where(and(inArray(accountingPostingRequests.companyId, allCompanyIds), eq(accountingPostingRequests.sourceType, "perpetual-po-git"),
      sql`EXISTS (SELECT 1 FROM ${purchaseOrders} AS audit_git_po
        WHERE audit_git_po.id IN (${relevantPos}) AND audit_git_po.company_id = ${accountingPostingRequests.companyId}
          AND ${accountingPostingRequests.sourceId} = audit_git_po.id::text)`));
  const relevantGitVoucher = sql`EXISTS (SELECT 1 FROM ${purchaseOrders} AS audit_po
    WHERE audit_po.id IN (${relevantPos}) AND audit_po.company_id = ${vouchers.companyId}
      AND ${vouchers.voucherNumber} = concat('GIT-PO-',audit_po.id))`;
  const relevantStockIn = sql`EXISTS (SELECT 1 FROM ${containers} AS audit_container
    WHERE audit_container.id IN (${relevantContainerIds}) AND audit_container.company_id = ${vouchers.companyId}
      AND (${vouchers.voucherNumber} = concat('STOCK-IN-',audit_container.id)
        OR ${vouchers.voucherNumber} LIKE concat('STOCK-IN-',audit_container.id,'-%')))`;
  // Capture exact legacy parent number candidates even if their supplier or
  // credit-account lines no longer match. The planner will reject ambiguity.
  const legacyParentNumberCandidate = and(eq(vouchers.companyId,erpCompanyId),sql`EXISTS (
    SELECT 1 FROM ${purchaseOrders} AS audit_parent_po
    WHERE audit_parent_po.id IN (${relevantPos}) AND audit_parent_po.company_id <> ${erpCompanyId}
      AND (left(${vouchers.voucherNumber},length(concat('IC-',audit_parent_po.company_id,'-',audit_parent_po.po_number,'-')))=concat('IC-',audit_parent_po.company_id,'-',audit_parent_po.po_number,'-')
        OR left(${vouchers.voucherNumber},length(concat('IC-',audit_parent_po.po_number,'-')))=concat('IC-',audit_parent_po.po_number,'-')
        OR left(${vouchers.voucherNumber},length(concat('INTERCO-PARENT-',audit_parent_po.po_number,'-')))=concat('INTERCO-PARENT-',audit_parent_po.po_number,'-')
        OR left(${vouchers.voucherNumber},length(concat('INTERCO-',audit_parent_po.po_number,'-')))=concat('INTERCO-',audit_parent_po.po_number,'-'))
  )`);
  const selectedVoucherPredicate = and(inArray(vouchers.companyId, allCompanyIds), or(
    legacyParentNumberCandidate,
    inArray(vouchers.id, taggedVoucherIds), inArray(vouchers.id, poVoucherIds), relevantGitVoucher, relevantStockIn,
    inArray(vouchers.id, gitMarkers),
    parentVoucherIds.length ? inArray(vouchers.id, parentVoucherIds) : sql`false`
  ));
  // Run the correlated historical selection once (it ran three times); every selected row is also in the final set.
  const selected = boundedEvidence(await tx.select({ id: vouchers.id, reversalOf: vouchers.reversalOfVoucherId }).from(vouchers).where(selectedVoucherPredicate).limit(limit), "vouchers");
  const selectedIds = sql.param(selected.map((v) => v.id)), originalIds = sql.param(selected.flatMap((v) => (v.reversalOf === null ? [] : [v.reversalOf])));
  // Preserve originals, reversals and complete mixed journal/payment counterpart lines.
  const voucherPredicate = and(inArray(vouchers.companyId, allCompanyIds), sql`(${vouchers.id} = ANY(${selectedIds}::int[])
    OR ${vouchers.reversalOfVoucherId} = ANY(${selectedIds}::int[]) OR ${vouchers.id} = ANY(${originalIds}::int[]))`);
  const voucherRows = boundedEvidence(await tx.select().from(vouchers).where(voucherPredicate).orderBy(vouchers.id).limit(limit), "vouchers");
  // Materialize the already verified voucher IDs once on this same snapshot.
  // Do not rerun the expensive correlated historical selection for each page.
  const allVoucherIds = voucherRows.map((v) => v.id);
  const entries = await collectAuditPartitions("voucher entries", (after, size) => tx.select().from(voucherEntries)
    .where(and(inArray(voucherEntries.companyId, allCompanyIds), inArray(voucherEntries.voucherId, allVoucherIds), gt(voucherEntries.id, after)))
    .orderBy(voucherEntries.id).limit(size), (row) => row.id, MAX_EVIDENCE_ROWS);
  const postingMarkers = await collectAuditPartitions("voucher identities", (after, size) => tx.select().from(accountingPostingRequests)
    .where(and(inArray(accountingPostingRequests.companyId, allCompanyIds), inArray(accountingPostingRequests.voucherId, allVoucherIds), gt(accountingPostingRequests.id, after)))
    .orderBy(accountingPostingRequests.id).limit(size), (row) => row.id, MAX_EVIDENCE_ROWS);
  // Capture explicit presence/absence for every authorized company; an absent
  // per-PO GIT journal alone does not establish the accounting basis.
  const inventoryCutovers = [];
  for (const companyId of allCompanyIds) {
    inventoryCutovers.push({ companyId, cutover: await getInventoryCutover(tx, companyId) });
  }
  return {
    inventoryCutovers, supplierMasters, pos, physical, lines, stockCatalog, stockAliases, stockGroups: stockGroupCatalog, stockCategories: stockCategoryCatalog, charges, attachedDocuments, freight, freightPayments, sales, receipts, receiptLines, trades, tradeSourcePos, tradeLineLinks, tradeReceipts,
    payments, allocations, settings, globalParentValue: globalParent?.value ?? null, links, posConfigs, transfers, policies, ledgerMasters,
    creditAccountIds: ids, parentMarkers: relevantMarkers, voucherRows, entries, postingMarkers,
  };
}
