import type { collectCutoverDocuments } from "./collectCutoverDocuments";
import type { collectCutoverCompanyControls } from "../payment-core/collectCutoverCompanyControls";
import { exactAmount, historicalParentLinks, supplierIdentityCandidates } from "../payment-core/cutoverAuditCore";
import { buildHistoricalOtwGroupPreflight } from "./historicalOtwGroupPreflight";
import { defined } from "@shared/defined";

type Documents = Awaited<ReturnType<typeof collectCutoverDocuments>>;
type Controls = Awaited<ReturnType<typeof collectCutoverCompanyControls>>;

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
  const issues: Array<{ code: string; supplierId?: number; companyId?: number; voucherId?: number; detail: string }> =
    [];
  const supplierRows = [...source, ...target].map((supplier) => {
    const lines = tagged.get(supplier.id) ?? [];
    for (const line of lines) {
      const voucher = voucherById.get(line.voucherId);
      if (!voucher || voucher.companyId !== line.companyId)
        issues.push({
          code: "supplier-entry-owner-mismatch",
          supplierId: supplier.id,
          companyId: line.companyId,
          voucherId: line.voucherId,
          detail: "Tagged supplier entry does not have matching original voucher ownership",
        });
    }
    const companyRows = controls
      .map((control) => {
        const official = control.ledger.find((row) => row.kind === "supplier" && row.id === supplier.id);
        const opening = official?.masterOpening ?? "0.00";
        const owned = lines.filter((line) => {
          const voucher = voucherById.get(line.voucherId);
          return (
            voucher &&
            line.companyId === voucher.companyId &&
            voucher.companyId === control.companyId &&
            !voucher.deletedAt &&
            !voucher.optional &&
            (voucher.effectiveDate ?? voucher.voucherDate) <= asOf &&
            line.ledgerAccountId === null &&
            line.bankAccountId === null &&
            line.fixedAssetId === null
          );
        });
        let movement = exactAmount("0");
        let debit = exactAmount("0");
        let credit = exactAmount("0");
        const currencyTotals = new Map<
          string,
          { debit: ReturnType<typeof exactAmount>; credit: ReturnType<typeof exactAmount> }
        >();
        for (const line of owned) {
          const voucher = defined(voucherById.get(line.voucherId), "owned line voucher");
          const dr = exactAmount(line.baseDebitAmount ?? line.debitAmount ?? "0");
          const cr = exactAmount(line.baseCreditAmount ?? line.creditAmount ?? "0");
          movement = movement.plus(dr).minus(cr);
          debit = debit.plus(dr);
          credit = credit.plus(cr);
          const currency = (line.transactionCurrency ?? voucher.currency).toUpperCase();
          if (
            currency !== "USD" &&
            (!line.historicalExchangeRate ||
              !line.rateConvention ||
              line.baseDebitAmount === null ||
              line.baseCreditAmount === null ||
              line.transactionDebitAmount === null ||
              line.transactionCreditAmount === null)
          ) {
            issues.push({
              code: "unresolved-fx",
              supplierId: supplier.id,
              companyId: control.companyId,
              voucherId: voucher.id,
              detail: "Native and historical base evidence incomplete",
            });
          }
          const totals = currencyTotals.get(currency) ?? { debit: exactAmount("0"), credit: exactAmount("0") };
          totals.debit = totals.debit.plus(
            exactAmount(line.transactionDebitAmount ?? (currency === "USD" ? (line.debitAmount ?? "0") : "0"))
          );
          totals.credit = totals.credit.plus(
            exactAmount(line.transactionCreditAmount ?? (currency === "USD" ? (line.creditAmount ?? "0") : "0"))
          );
          currencyTotals.set(currency, totals);
        }
        const recomputed = exactAmount(opening).plus(movement).toFixed(2);
        const canonical = official?.historicalBaseClosing ?? "0.00";
        if (recomputed !== canonical)
          issues.push({
            code: "supplier-balance-mismatch",
            supplierId: supplier.id,
            companyId: control.companyId,
            detail: `Evidence ${recomputed}; canonical ${canonical}`,
          });
        if (official?.openingSideAssumed)
          issues.push({
            code: "assumed-opening-side",
            supplierId: supplier.id,
            companyId: control.companyId,
            detail: "Opening side needs evidence",
          });
        if (
          control.companyId === supplier.companyId &&
          supplier.openingCurrency &&
          supplier.openingCurrency !== "USD" &&
          (!supplier.openingNativeAmount || !supplier.openingHistoricalRate || !supplier.openingBaseAmount)
        ) {
          issues.push({
            code: "unresolved-opening-fx",
            supplierId: supplier.id,
            companyId: control.companyId,
            detail: "Native supplier opening evidence incomplete",
          });
        }
        return {
          companyId: control.companyId,
          opening,
          debit: debit.toFixed(6),
          credit: credit.toFixed(6),
          recomputed,
          canonical,
          evidenceLineIds: owned.map((line) => line.id),
          byCurrency: [...currencyTotals]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([currency, totals]) => ({
              currency,
              debit: totals.debit.toFixed(6),
              credit: totals.credit.toFixed(6),
            })),
        };
      })
      .filter((row) => row.companyId === supplier.companyId || row.evidenceLineIds.length || row.canonical !== "0.00");
    const total = companyRows.reduce((sum, row) => sum.plus(exactAmount(row.canonical)), exactAmount("0")).toFixed(2);
    return {
      supplierId: supplier.id,
      ownerCompanyId: supplier.companyId,
      name: supplier.name,
      code: supplier.code,
      balanceByPostingCompany: companyRows,
      total,
      taggedEntryIds: lines.map((line) => line.id),
      matchCandidates: supplier.companyId === erpCompanyId ? supplierIdentityCandidates(supplier, target) : [],
    };
  });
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
      const reason = !c
        ? "missing-container"
        : c.deleted
          ? "deleted"
          : c.companyId !== erpCompanyId
            ? "other-owner"
            : receiptContainers.has(containerId) ||
                soldContainers.has(containerId) ||
                c.offloadDate ||
                c.status !== "OTW"
              ? "history-only"
              : linkedContainers.has(containerId)
                ? "already-linked"
                : pos.some((po) => po.companyId !== erpCompanyId || po.status !== "Open")
                  ? "mixed-or-closed-po"
                  : "otw-review";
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
