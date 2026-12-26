import type { ContainerDetail } from "@/pages/factory/daybook/entry-views/types";
/**
 * Factory Daybook entry detail modal.
 *
 * Roughly 1,400 lines of the original page, and self-contained: it takes an
 * entry and a close handler and owns everything else itself.
 */
import { LoadingState } from "@/components/ui/page-state";
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import type { DaybookEntry } from "./types";
import { ContainerImportView } from "./entry-views/ContainerImportView";
import { PayrollPaymentView } from "./entry-views/PayrollPaymentView";
import { MixBatchView } from "./entry-views/MixBatchView";
import { LoadingCreatedView } from "./entry-views/LoadingCreatedView";
import { OpenContainerButton } from "./entry-views/OpenContainerButton";
import { useViewEntryModalModel } from "./ViewEntryModalModel";
import { ViewEntryLoadFailure } from "./ViewEntryLoadFailure";
import { ViewEntryVoucherView } from "./ViewEntryVoucherView";
import { ViewEntryBaleStockSection } from "./ViewEntryBaleStockSection";
import { ViewEntryOffloadRawStockSection } from "./ViewEntryOffloadRawStockSection";
import { ViewEntryTransactionDetailsSection } from "./ViewEntryTransactionDetailsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, FactoryBooksMessage } from "@/i18n/catalog/factory-books";

interface ViewEntryModalProps {
  entry: DaybookEntry;
  onClose: () => void;
  onNavigate: (path: string) => void;
  formatDisplayDate: (d: string) => string;
}

export function ViewEntryModal(props: ViewEntryModalProps) {
  const { entry, formatDisplayDate } = props;
  const m = useViewEntryModalModel({ entry });
  if (m.detailsFailed)
    return <ViewEntryLoadFailure entry={entry} formatDisplayDate={formatDisplayDate} onRetry={m.retryDetails} />;
  return <ViewEntryDetails m={m} {...props} />;
}

function ViewEntryDetails({
  m,
  entry,
  onClose,
  onNavigate,
  formatDisplayDate,
}: ViewEntryModalProps & { m: ReturnType<typeof useViewEntryModalModel> }) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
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
    return (
      <ViewEntryBaleStockSection
        badgeVariant={badgeVariant}
        badgeClass={badgeClass}
        formatDisplayDate={formatDisplayDate}
        entry={entry}
        bales={bales}
      />
    );
  }

  // ── OFFLOAD_RAW_STOCK enriched view ────────────────────────────────────────
  if (isOffloadRawStock) {
    return (
      <ViewEntryOffloadRawStockSection
        badgeVariant={badgeVariant}
        badgeClass={badgeClass}
        formatDisplayDate={formatDisplayDate}
        entry={entry}
        c={metaContainerDetail}
        metaContainerId={metaContainerId}
        onClose={onClose}
        onNavigate={onNavigate}
      />
    );
  }
  // ── COMMISSION enriched view ───────────────────────────────────────────────
  if (isCommission) {
    const c = metaContainerDetail;
    const renderOpenContainerButton = () => (
      <div className="space-y-4">
        <div className="rounded-md border p-4 space-y-2">
          {!c && metaContainerId ? (
            <LoadingState
              title={t("factory-books.loadingContainerDetails")}
              className="min-h-0 border-0 bg-transparent p-0 sm:p-0"
            />
          ) : c ? (
            <SupplierSection c={c} metaContainerId={metaContainerId} onClose={onClose} onNavigate={onNavigate} />
          ) : null}
        </div>
        <div className="rounded-md border px-4 py-3 space-y-1">
          <p className="text-xs text-muted-foreground">{t("factory-books.commissionAmount")}</p>
          <DaybookEntryAmount entry={entry} />
          {entry.description && <p className="text-sm text-muted-foreground mt-1">{entry.description}</p>}
        </div>
      </div>
    );
    return (
      <>
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle>{t("factory-books.commission")}</DialogTitle>
            <Badge variant={badgeVariant} className={badgeClass}>
              {t("factory-books.commission")}
            </Badge>
          </div>
          <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
        </DialogHeader>
        {renderOpenContainerButton()}
      </>
    );
  }

  // ── WASTE_DISPOSAL enriched view ───────────────────────────────────────────
  if (isWasteDisposal) {
    return renderEntryModal(badgeVariant, badgeClass, formatDisplayDate, entry);
  }

  // ── OTHER_CHARGE enriched view ─────────────────────────────────────────────
  if (isOtherCharge) {
    const c = otherChargeContainerDetail;
    return (
      <>
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle>{t("factory-books.otherCharge")}</DialogTitle>
            <Badge variant={badgeVariant} className={badgeClass}>
              {t("factory-books.otherCharge")}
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
                    {tNode("factory-books.container", {
                      containerNumber: <span className="font-mono">{c.containerNumber}</span>,
                    })}
                  </p>
                </div>
                <OpenContainerButton containerId={entry.referenceId} onClose={onClose} onNavigate={onNavigate} />
              </div>
            </div>
          )}
          <div className="rounded-md border px-4 py-3 space-y-1">
            <p className="text-xs text-muted-foreground">{t("factory-books.amount2")}</p>
            <DaybookEntryAmount entry={entry} />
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
      isBaleRemoval={isBaleRemoval}
      bales={bales}
      hasBalesMeta={hasBalesMeta}
      onClose={onClose}
      onNavigate={onNavigate}
    />
  );
}

function renderEntryModal(
  badgeVariant: "destructive" | "default" | "secondary" | "outline",
  badgeClass: string | undefined,
  formatDisplayDate: (d: string) => string,
  entry: DaybookEntry
) {
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>
            <FactoryBooksMessage k="factory-books.wasteDisposal" />
          </DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            <FactoryBooksMessage k="factory-books.wasteDisposal" />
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
          <p className="text-xs text-muted-foreground">
            <FactoryBooksMessage k="factory-books.writtenOffValue" />
          </p>
          <DaybookEntryAmount entry={entry} />
        </div>
      </div>
    </>
  );
}

function SupplierSection({
  c,
  metaContainerId,
  onClose,
  onNavigate,
}: {
  c: ContainerDetail;
  metaContainerId: number | undefined;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  const { tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="flex items-start justify-between gap-2 flex-wrap">
      <div>
        <p className="font-semibold text-base">{c.containerNumber}</p>
        {c.supplierName && (
          <p className="text-xs text-muted-foreground">
            {tNode("factory-books.supplier", { supplierName: c.supplierName })}
          </p>
        )}
      </div>
      <OpenContainerButton containerId={metaContainerId} onClose={onClose} onNavigate={onNavigate} />
    </div>
  );
}
