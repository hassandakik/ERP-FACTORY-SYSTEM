/**
 * Read-only group-wide discovery. This is deliberately not an eligibility or
 * posting planner: a PO with no separate GIT journal can be periodic, carried
 * by an opening journal, or unresolved. Never synthesize a GIT debit.
 */
type PreflightEvidence = {
  physical: readonly {
    id: number;
    companyId: number;
    containerNumber: string;
    status: string;
    deleted: boolean;
    offloadDate: string | null;
  }[];
  pos: readonly {
    id: number;
    companyId: number;
    containerId: number;
    supplierId: number;
    voucherId: number | null;
    status: string;
    freightPaidBy: string | null;
  }[];
  supplierMasters: readonly { id: number; companyId: number }[];
  receipts: readonly { containerId: number }[];
  sales: readonly { containerId: number }[];
  trades: readonly { physicalContainerId: number }[];
  voucherRows: readonly {
    id: number;
    companyId: number;
    voucherNumber: string;
    voucherType: string;
    voucherDate: string;
    effectiveDate: string | null;
    optional: boolean;
    deletedAt: Date | null;
    reversalOfVoucherId: number | null;
  }[];
  entries: readonly {
    voucherId: number;
    companyId: number;
    ledgerAccountId: number | null;
    debitAmount: string | null;
    creditAmount: string | null;
  }[];
  ledgerMasters: readonly { id: number; companyId: number; code: string }[];
  postingMarkers: readonly {
    companyId: number;
    voucherId: number;
    sourceType: string;
    sourceId: string;
  }[];
  inventoryCutovers: readonly {
    companyId: number;
    cutover: { effectiveFrom: string; openingVoucherId: number | null; status: string } | null;
  }[];
};

type ParentLink = {
  poId: number;
  status: string;
  parentVoucherId: number | null;
  originalParentCompanyId: number | null;
};

export function buildHistoricalOtwGroupPreflight(
  d: PreflightEvidence,
  sourceCompanyId: number,
  asOf: string,
  parentLinks: readonly ParentLink[]
) {
  const supplierOwners = new Map(d.supplierMasters.map((s) => [s.id, s.companyId]));
  const vouchers = new Map(d.voucherRows.map((v) => [v.id, v]));
  const accountById = new Map(d.ledgerMasters.map((a) => [a.id, a]));
  const parents = new Map(parentLinks.map((p) => [p.poId, p]));
  const cutovers = new Map(d.inventoryCutovers.map((c) => [c.companyId, c.cutover]));
  const reversed = new Set(
    d.voucherRows
      .filter((v) => !v.deletedAt && !v.optional && (v.effectiveDate ?? v.voucherDate) <= asOf)
      .map((v) => v.reversalOfVoucherId)
      .filter((id): id is number => id !== null)
  );
  const isLive = (v: PreflightEvidence["voucherRows"][number]) =>
    !v.deletedAt &&
    !v.optional &&
    !v.reversalOfVoucherId &&
    !reversed.has(v.id) &&
    (v.effectiveDate ?? v.voucherDate) <= asOf;
  const poGroups = new Map<number, PreflightEvidence["pos"][number][]>();
  for (const po of d.pos) {
    const group = poGroups.get(po.containerId) ?? [];
    group.push(po);
    poGroups.set(po.containerId, group);
  }
  const entryGroups = new Map<number, PreflightEvidence["entries"][number][]>();
  for (const entry of d.entries) {
    const group = entryGroups.get(entry.voucherId) ?? [];
    group.push(entry);
    entryGroups.set(entry.voucherId, group);
  }
  const gitMarkers = new Map<string, number[]>();
  for (const marker of d.postingMarkers) {
    if (marker.sourceType !== "perpetual-po-git") continue;
    const key = marker.companyId + ":" + marker.sourceId;
    const group = gitMarkers.get(key) ?? [];
    group.push(marker.voucherId);
    gitMarkers.set(key, group);
  }
  const received = new Set(d.receipts.map((r) => r.containerId));
  const sold = new Set(d.sales.map((r) => r.containerId));
  const linked = new Set(d.trades.map((r) => r.physicalContainerId));
  const rows = d.physical
    .filter((c) => {
      const pos = poGroups.get(c.id) ?? [];
      return (
        c.status === "OTW" &&
        !c.deleted &&
        (c.companyId === sourceCompanyId || pos.some((po) => supplierOwners.get(po.supplierId) === sourceCompanyId))
      );
    })
    .map((c) => {
      const pos = (poGroups.get(c.id) ?? []).slice().sort((a, b) => a.id - b.id);
      const stockIn = d.voucherRows.some(
        (v) =>
          v.companyId === c.companyId &&
          isLive(v) &&
          (v.voucherNumber === "STOCK-IN-" + c.id || v.voucherNumber.startsWith("STOCK-IN-" + c.id + "-"))
      );
      const historyOnly = Boolean(c.offloadDate || received.has(c.id) || sold.has(c.id) || stockIn);
      return {
        containerId: c.id,
        containerNumber: c.containerNumber,
        companyId: c.companyId,
        historyOnly,
        alreadyLinked: linked.has(c.id),
        mixedOrMultiplePos: pos.length !== 1 || pos.some((p) => p.companyId !== c.companyId || p.status !== "Open"),
        pos: pos.map((po) => {
          const voucher = po.voucherId === null ? undefined : vouchers.get(po.voucherId);
          const validPurchase = Boolean(
            voucher && voucher.companyId === po.companyId && voucher.voucherType === "Purchase" && isLive(voucher)
          );
          const purchaseLines = validPurchase && voucher ? (entryGroups.get(voucher.id) ?? []) : [];
          const debitCodes = [
            ...new Set(
              purchaseLines
                .filter(
                  (e) =>
                    e.companyId === po.companyId &&
                    e.ledgerAccountId !== null &&
                    Number(e.debitAmount ?? "0") > 0 &&
                    Number(e.creditAmount ?? "0") === 0
                )
                .flatMap((e) => {
                  const a = e.ledgerAccountId === null ? undefined : accountById.get(e.ledgerAccountId);
                  return a?.companyId === po.companyId ? [a.code] : [];
                })
            ),
          ].sort();
          const markerIds = new Set(gitMarkers.get(po.companyId + ":" + po.id) ?? []);
          const linkedGitVoucherIds = d.voucherRows
            .filter(
              (v) =>
                v.companyId === po.companyId &&
                v.voucherType === "Journal" &&
                isLive(v) &&
                (v.voucherNumber === "GIT-PO-" + po.id || markerIds.has(v.id))
            )
            .map((v) => v.id)
            .sort((a, b) => a - b);
          const cutover = cutovers.get(po.companyId);
          const directGit = debitCodes.includes("GOODS_IN_TRANSIT");
          const purchases = debitCodes.includes("PURCHASES");
          const capitalizationEvidence = !validPurchase
            ? "invalid-original-purchase"
            : directGit && linkedGitVoucherIds.length
              ? "conflicting-git-evidence"
              : directGit
                ? "direct-git-review"
                : linkedGitVoucherIds.length === 1
                  ? "linked-git-review"
                  : linkedGitVoucherIds.length > 1
                    ? "conflicting-git-evidence"
                    : purchases && cutover === null
                      ? "legacy-periodic-review"
                      : purchases && cutover
                        ? "opening-or-missing-git-review"
                        : "unresolved";
          const parent = parents.get(po.id);
          return {
            poId: po.id,
            supplierId: po.supplierId,
            supplierOwnerCompanyId: supplierOwners.get(po.supplierId) ?? null,
            foreignSupplierOwner:
              supplierOwners.has(po.supplierId) && supplierOwners.get(po.supplierId) !== po.companyId,
            parentPaidFreight: po.freightPaidBy === "parent",
            originalPurchaseVoucherId: po.voucherId,
            validOriginalPurchase: validPurchase,
            purchaseDebitAccountCodes: debitCodes,
            linkedGitVoucherIds,
            capitalizationEvidence,
            recordedInventoryCutover: cutover ?? null,
            inventoryCutoverEvidenceCaptured: cutovers.has(po.companyId),
            parentLinkStatus: parent?.status ?? "not-recorded",
            parentVoucherId: parent?.parentVoucherId ?? null,
            originalParentCompanyId: parent?.originalParentCompanyId ?? null,
          };
        }),
      };
    })
    .sort((a, b) => a.companyId - b.companyId || a.containerId - b.containerId);
  const companyIds = [...new Set(rows.map((r) => r.companyId))];
  const companies = companyIds.map((companyId) => {
    const owned = rows.filter((r) => r.companyId === companyId);
    const active = owned.filter((r) => !r.historyOnly && !r.alreadyLinked);
    const pos = active.flatMap((r) => r.pos);
    return {
      companyId,
      containers: active.length,
      purchaseOrders: pos.length,
      historyOnlyOrLinked: owned.length - active.length,
      foreignSupplierPos: pos.filter((p) => p.foreignSupplierOwner).length,
      parentPaidFreightPos: pos.filter((p) => p.parentPaidFreight).length,
      legacyPeriodicPos: pos.filter((p) => p.capitalizationEvidence === "legacy-periodic-review").length,
      missingOrConflictingGitPos: pos.filter((p) =>
        [
          "legacy-periodic-review",
          "opening-or-missing-git-review",
          "unresolved",
          "invalid-original-purchase",
          "conflicting-git-evidence",
        ].includes(p.capitalizationEvidence)
      ).length,
      foreignSupplierWithoutRecordedParentPos: pos.filter(
        (p) => p.foreignSupplierOwner && p.parentLinkStatus !== "recorded"
      ).length,
    };
  });
  return { rows, companies, postingAuthorized: false as const };
}
