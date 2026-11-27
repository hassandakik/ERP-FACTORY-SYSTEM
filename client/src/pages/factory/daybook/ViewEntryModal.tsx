/**
 * Factory Daybook entry detail modal.
 *
 * Roughly 1,400 lines of the original page, and self-contained: it takes an
 * entry and a close handler and owns everything else itself.
 */
import { LoadingState } from "@/components/ui/page-state";
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/formatNumber";
import type { DaybookEntry } from "./types";
import { ContainerImportView } from "./entry-views/ContainerImportView";
import { PayrollPaymentView } from "./entry-views/PayrollPaymentView";
import { MixBatchView } from "./entry-views/MixBatchView";
import { LoadingCreatedView } from "./entry-views/LoadingCreatedView";
import { OpenContainerButton } from "./entry-views/OpenContainerButton";
import { useViewEntryModalModel } from "./ViewEntryModalModel";
import { ViewEntryVoucherView } from "./ViewEntryVoucherView";
import { ViewEntryBaleStockSection } from "./ViewEntryBaleStockSection";
import { ViewEntryOffloadRawStockSection } from "./ViewEntryOffloadRawStockSection";
import { ViewEntryTransactionDetailsSection } from "./ViewEntryTransactionDetailsSection";

export function ViewEntryModal({
  entry,
  onClose,
  onNavigate,
  formatDisplayDate,
}: {
  entry: DaybookEntry;
  onClose: () => void;
  onNavigate: (path: string) => void;
  formatDisplayDate: (d: string) => string;
}) {
  const m = useViewEntryModalModel({ entry });
  const {
    isVoucherBacked,
    isContainerImport,
    containerDetail,
    supplierBalance,
    isPayrollPayment,
    payrollSummary,
    badgeVariant,
    badgeClass,
    isMixBatchCreated,
    mixBatchDetail,
    mixBatchSources,
    isLoadingCreated,
    loadingOrder,
    isBaleStockEntry,
    bales,
    amt,
    sym,
    isOffloadRawStock,
    metaContainerDetail,
    metaContainerId,
    isCommission,
    isWasteDisposal,
    isOtherCharge,
    otherChargeContainerDetail,
    isBaleRemoval,
    hasBalesMeta,
  } = m;

  if (isVoucherBacked) {
    return <ViewEntryVoucherView m={m} entry={entry} formatDisplayDate={formatDisplayDate} />;
  }

  // ── CONTAINER_IMPORT enriched view ──────────────────────────────────────
  if (isContainerImport) {
    return (
      <ContainerImportView
        entry={entry}
        containerDetail={containerDetail}
        supplierBalance={supplierBalance}
        onClose={onClose}
        formatDisplayDate={formatDisplayDate}
        onNavigate={onNavigate}
      />
    );
  }

  // ── PAYROLL_PAYMENT enriched view ────────────────────────────────────────
  if (isPayrollPayment) {
    return (
      <PayrollPaymentView
        entry={entry}
        payrollSummary={payrollSummary}
        formatDisplayDate={formatDisplayDate}
        badgeVariant={badgeVariant}
        badgeClass={badgeClass}
      />
    );
  }

  // ── MIX_BATCH_CREATED / MIX_BATCH_TOPUP enriched view ────────────────────
  if (isMixBatchCreated) {
    return (
      <MixBatchView
        entry={entry}
        mixBatchDetail={mixBatchDetail}
        onClose={onClose}
        formatDisplayDate={formatDisplayDate}
        mixBatchSources={mixBatchSources}
        onNavigate={onNavigate}
      />
    );
  }

  // ── LOADING_CREATED enriched view ───────────────────────────────────────
  if (isLoadingCreated) {
    return (
      <LoadingCreatedView
        entry={entry}
        onClose={onClose}
        formatDisplayDate={formatDisplayDate}
        loadingOrder={loadingOrder}
        badgeVariant={badgeVariant}
        badgeClass={badgeClass}
        onNavigate={onNavigate}
      />
    );
  }

  // ── BALE_STOCK_ENTRY enriched view ────────────────────────────────────────
  if (isBaleStockEntry && bales.length > 0) {
    const totalAmt = amt;
    const amtPerBale = bales.length > 0 ? totalAmt / bales.length : 0;
    const groups = bales.reduce((acc: Record<string, { count: number; totalAmount: number }>, b) => {
      const key = b.productName || b.ref || "Unknown";
      if (!acc[key]) acc[key] = { count: 0, totalAmount: 0 };
      acc[key].count += 1;
      const price = b.productionPrice == null ? NaN : Number(b.productionPrice);
      acc[key].totalAmount += Number.isFinite(price) ? price : amtPerBale;
      return acc;
    }, {});
    const sortedGroups = Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
    return (
      <ViewEntryBaleStockSection
        badgeVariant={badgeVariant}
        badgeClass={badgeClass}
        formatDisplayDate={formatDisplayDate}
        entry={entry}
        sortedGroups={sortedGroups}
        sym={sym}
        bales={bales}
        totalAmt={totalAmt}
      />
    );
  }

  // ── OFFLOAD_RAW_STOCK enriched view ────────────────────────────────────────
  if (isOffloadRawStock) {
    const c = metaContainerDetail;
    return (
      <ViewEntryOffloadRawStockSection
        badgeVariant={badgeVariant}
        badgeClass={badgeClass}
        formatDisplayDate={formatDisplayDate}
        entry={entry}
        c={c}
        metaContainerId={metaContainerId}
        onClose={onClose}
        onNavigate={onNavigate}
        sym={sym}
        amt={amt}
      />
    );
  }

  // ── COMMISSION enriched view ───────────────────────────────────────────────
  if (isCommission) {
    const c = metaContainerDetail;
    return (
      <>
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle>Commission</DialogTitle>
            <Badge variant={badgeVariant} className={badgeClass}>
              Commission
            </Badge>
          </div>
          <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border p-4 space-y-2">
            {!c && metaContainerId ? (
              <LoadingState title="Loading container details…" className="min-h-0 border-0 bg-transparent p-0 sm:p-0" />
            ) : c ? (
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="font-semibold text-base">{c.containerNumber}</p>
                  {c.supplierName && <p className="text-xs text-muted-foreground">Supplier: {c.supplierName}</p>}
                </div>
                <OpenContainerButton containerId={metaContainerId} onClose={onClose} onNavigate={onNavigate} />
              </div>
            ) : null}
          </div>
          <div className="rounded-md border px-4 py-3 space-y-1">
            <p className="text-xs text-muted-foreground">Commission Amount</p>
            <p className="text-lg font-bold font-mono">
              {sym}
              {formatNumber(amt)}
            </p>
            {entry.description && <p className="text-sm text-muted-foreground mt-1">{entry.description}</p>}
          </div>
        </div>
      </>
    );
  }

  // ── WASTE_DISPOSAL enriched view ───────────────────────────────────────────
  if (isWasteDisposal) {
    return (
      <>
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle>Waste Disposal</DialogTitle>
            <Badge variant={badgeVariant} className={badgeClass}>
              Waste Disposal
            </Badge>
          </div>
          <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {entry.description && (
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium">{entry.description}</p>
            </div>
          )}
          <div className="rounded-md border px-4 py-3">
            <p className="text-xs text-muted-foreground">Written Off Value</p>
            <p className="text-lg font-bold font-mono">
              {sym}
              {formatNumber(amt)}
            </p>
          </div>
        </div>
      </>
    );
  }

  // ── OTHER_CHARGE enriched view ─────────────────────────────────────────────
  if (isOtherCharge) {
    const c = otherChargeContainerDetail;
    return (
      <>
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle>Other Charge</DialogTitle>
            <Badge variant={badgeVariant} className={badgeClass}>
              Other Charge
            </Badge>
          </div>
          <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {c && (
            <div className="rounded-md border p-4">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="font-semibold text-base">{c.supplierName || c.containerNumber}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Container: <span className="font-mono">{c.containerNumber}</span>
                  </p>
                </div>
                <OpenContainerButton containerId={entry.referenceId} onClose={onClose} onNavigate={onNavigate} />
              </div>
            </div>
          )}
          <div className="rounded-md border px-4 py-3 space-y-1">
            <p className="text-xs text-muted-foreground">Amount</p>
            <p className="text-lg font-bold font-mono">
              {sym}
              {formatNumber(amt)}
            </p>
            {entry.description && <p className="text-sm text-muted-foreground mt-1">{entry.description}</p>}
          </div>
        </div>
      </>
    );
  }

  return (
    <ViewEntryTransactionDetailsSection
      badgeVariant={badgeVariant}
      badgeClass={badgeClass}
      entry={entry}
      formatDisplayDate={formatDisplayDate}
      sym={sym}
      amt={amt}
      isBaleRemoval={isBaleRemoval}
      bales={bales}
      hasBalesMeta={hasBalesMeta}
      onClose={onClose}
      onNavigate={onNavigate}
    />
  );
}
