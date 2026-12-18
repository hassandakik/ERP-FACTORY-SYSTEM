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

type Voucher = PreflightEvidence["voucherRows"][number];
type Po = PreflightEvidence["pos"][number];
type Entry = PreflightEvidence["entries"][number];
type Container = PreflightEvidence["physical"][number];
type PreflightContext = {
  voucherRows: PreflightEvidence["voucherRows"];
  supplierOwners: Map<number, number>;
  vouchers: Map<number, Voucher>;
  accountById: Map<number, PreflightEvidence["ledgerMasters"][number]>;
  parents: Map<number, ParentLink>;
  cutovers: Map<number, PreflightEvidence["inventoryCutovers"][number]["cutover"]>;
  isLive: (v: Voucher) => boolean;
  poGroups: Map<number, Po[]>;
  entryGroups: Map<number, Entry[]>;
  gitMarkers: Map<string, number[]>;
  received: Set<number>;
  sold: Set<number>;
  linked: Set<number>;
};

function pushTo<K, V>(groups: Map<K, V[]>, key: K, value: V): void {
  const group = groups.get(key) ?? [];
  group.push(value);
  groups.set(key, group);
}

/** How the original purchase capitalised the goods in transit, as review evidence. */
function capitalizationEvidenceOf(evidence: {
  validPurchase: boolean;
  debitCodes: string[];
  linkedGitVoucherIds: number[];
  cutover: PreflightEvidence["inventoryCutovers"][number]["cutover"] | undefined;
}): string {
  const { debitCodes, linkedGitVoucherIds, cutover } = evidence;
  const directGit = debitCodes.includes("GOODS_IN_TRANSIT");
  const purchases = debitCodes.includes("PURCHASES");
  if (!evidence.validPurchase) return "invalid-original-purchase";
  if (directGit && linkedGitVoucherIds.length) return "conflicting-git-evidence";
  if (directGit) return "direct-git-review";
  if (linkedGitVoucherIds.length === 1) return "linked-git-review";
  if (linkedGitVoucherIds.length > 1) return "conflicting-git-evidence";
  if (!purchases) return "unresolved";
  if (cutover === null) return "legacy-periodic-review";
  return cutover ? "opening-or-missing-git-review" : "unresolved";
}

/** The PO company's own ledger codes debited (and not credited) by its original purchase. */
function purchaseDebitCodes(ctx: PreflightContext, po: Po, purchaseLines: Entry[]): string[] {
  return [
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
          const a = e.ledgerAccountId === null ? undefined : ctx.accountById.get(e.ledgerAccountId);
          return a?.companyId === po.companyId ? [a.code] : [];
        })
    ),
  ].sort();
}

/** Live GIT journals of a PO: by its deterministic number or a perpetual-po-git marker. */
function linkedGitVouchers(ctx: PreflightContext, po: Po): number[] {
  const markerIds = new Set(ctx.gitMarkers.get(po.companyId + ":" + po.id) ?? []);
  return ctx.voucherRows
    .filter(
      (v) =>
        v.companyId === po.companyId &&
        v.voucherType === "Journal" &&
        ctx.isLive(v) &&
        (v.voucherNumber === "GIT-PO-" + po.id || markerIds.has(v.id))
    )
    .map((v) => v.id)
    .sort((a, b) => a - b);
}

/** Whether the PO's original voucher is a live Purchase of its company, and that voucher's lines. */
function originalPurchase(ctx: PreflightContext, po: Po) {
  const voucher = po.voucherId === null ? undefined : ctx.vouchers.get(po.voucherId);
  const validPurchase = Boolean(
    voucher && voucher.companyId === po.companyId && voucher.voucherType === "Purchase" && ctx.isLive(voucher)
  );
  const purchaseLines = validPurchase && voucher ? (ctx.entryGroups.get(voucher.id) ?? []) : [];
  return { validPurchase, purchaseLines };
}

function poPreflightRow(ctx: PreflightContext, po: Po) {
  const { validPurchase, purchaseLines } = originalPurchase(ctx, po);
  const debitCodes = purchaseDebitCodes(ctx, po, purchaseLines);
  const linkedGitVoucherIds = linkedGitVouchers(ctx, po);
  const cutover = ctx.cutovers.get(po.companyId);
  const capitalizationEvidence = capitalizationEvidenceOf({ validPurchase, debitCodes, linkedGitVoucherIds, cutover });
  const parent = ctx.parents.get(po.id);
  return {
    poId: po.id,
    supplierId: po.supplierId,
    supplierOwnerCompanyId: ctx.supplierOwners.get(po.supplierId) ?? null,
    foreignSupplierOwner:
      ctx.supplierOwners.has(po.supplierId) && ctx.supplierOwners.get(po.supplierId) !== po.companyId,
    parentPaidFreight: po.freightPaidBy === "parent",
    originalPurchaseVoucherId: po.voucherId,
    validOriginalPurchase: validPurchase,
    purchaseDebitAccountCodes: debitCodes,
    linkedGitVoucherIds,
    capitalizationEvidence,
    recordedInventoryCutover: cutover ?? null,
    inventoryCutoverEvidenceCaptured: ctx.cutovers.has(po.companyId),
    parentLinkStatus: parent?.status ?? "not-recorded",
    parentVoucherId: parent?.parentVoucherId ?? null,
    originalParentCompanyId: parent?.originalParentCompanyId ?? null,
  };
}

function containerPreflightRow(ctx: PreflightContext, c: Container) {
  const pos = (ctx.poGroups.get(c.id) ?? []).slice().sort((a, b) => a.id - b.id);
  const stockIn = ctx.voucherRows.some(
    (v) =>
      v.companyId === c.companyId &&
      ctx.isLive(v) &&
      (v.voucherNumber === "STOCK-IN-" + c.id || v.voucherNumber.startsWith("STOCK-IN-" + c.id + "-"))
  );
  const historyOnly = Boolean(c.offloadDate || ctx.received.has(c.id) || ctx.sold.has(c.id) || stockIn);
  return {
    containerId: c.id,
    containerNumber: c.containerNumber,
    companyId: c.companyId,
    historyOnly,
    alreadyLinked: ctx.linked.has(c.id),
    mixedOrMultiplePos: pos.length !== 1 || pos.some((p) => p.companyId !== c.companyId || p.status !== "Open"),
    pos: pos.map((po) => poPreflightRow(ctx, po)),
  };
}

const MISSING_OR_CONFLICTING_GIT = [
  "legacy-periodic-review",
  "opening-or-missing-git-review",
  "unresolved",
  "invalid-original-purchase",
  "conflicting-git-evidence",
];

function companyPreflight(rows: ReturnType<typeof containerPreflightRow>[], companyId: number) {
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
    missingOrConflictingGitPos: pos.filter((p) => MISSING_OR_CONFLICTING_GIT.includes(p.capitalizationEvidence)).length,
    foreignSupplierWithoutRecordedParentPos: pos.filter(
      (p) => p.foreignSupplierOwner && p.parentLinkStatus !== "recorded"
    ).length,
  };
}

export function buildHistoricalOtwGroupPreflight(
  d: PreflightEvidence,
  sourceCompanyId: number,
  asOf: string,
  parentLinks: readonly ParentLink[]
) {
  const reversed = new Set(
    d.voucherRows
      .filter((v) => !v.deletedAt && !v.optional && (v.effectiveDate ?? v.voucherDate) <= asOf)
      .map((v) => v.reversalOfVoucherId)
      .filter((id): id is number => id !== null)
  );
  const isLive = (v: Voucher) =>
    !v.deletedAt &&
    !v.optional &&
    !v.reversalOfVoucherId &&
    !reversed.has(v.id) &&
    (v.effectiveDate ?? v.voucherDate) <= asOf;
  const poGroups = new Map<number, Po[]>();
  for (const po of d.pos) pushTo(poGroups, po.containerId, po);
  const entryGroups = new Map<number, Entry[]>();
  for (const entry of d.entries) pushTo(entryGroups, entry.voucherId, entry);
  const gitMarkers = new Map<string, number[]>();
  for (const marker of d.postingMarkers) {
    if (marker.sourceType !== "perpetual-po-git") continue;
    pushTo(gitMarkers, marker.companyId + ":" + marker.sourceId, marker.voucherId);
  }
  const ctx: PreflightContext = {
    voucherRows: d.voucherRows,
    supplierOwners: new Map(d.supplierMasters.map((s) => [s.id, s.companyId])),
    vouchers: new Map(d.voucherRows.map((v) => [v.id, v])),
    accountById: new Map(d.ledgerMasters.map((a) => [a.id, a])),
    parents: new Map(parentLinks.map((p) => [p.poId, p])),
    cutovers: new Map(d.inventoryCutovers.map((c) => [c.companyId, c.cutover])),
    isLive,
    poGroups,
    entryGroups,
    gitMarkers,
    received: new Set(d.receipts.map((r) => r.containerId)),
    sold: new Set(d.sales.map((r) => r.containerId)),
    linked: new Set(d.trades.map((r) => r.physicalContainerId)),
  };
  const rows = d.physical
    .filter((c) => {
      const pos = poGroups.get(c.id) ?? [];
      return (
        c.status === "OTW" &&
        !c.deleted &&
        (c.companyId === sourceCompanyId || pos.some((po) => ctx.supplierOwners.get(po.supplierId) === sourceCompanyId))
      );
    })
    .map((c) => containerPreflightRow(ctx, c))
    .sort((a, b) => a.companyId - b.companyId || a.containerId - b.containerId);
  const companyIds = [...new Set(rows.map((r) => r.companyId))];
  const companies = companyIds.map((companyId) => companyPreflight(rows, companyId));
  return { rows, companies, postingAuthorized: false as const };
}
