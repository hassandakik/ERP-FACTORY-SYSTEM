/**
 * MIX_BATCH_CREATED / MIX_BATCH_TOPUP detail view: sources and resulting batch.
 *
 * Extracted from ViewEntryModal, where it was an early-return branch. The
 * branch declared no hooks, so this is a straight move behind a props
 * boundary rather than a behavioural change.
 */
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/formatNumber";
import type { DaybookEntry, DisplayDate, MixBatchDetail, MixBatchSource, Navigate } from "./types";
import { apiNumber } from "./types";
import { ViewUsd } from "@/components/ViewUsd";
import { MixBatchSourcesTable } from "./MixBatchSourcesTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function MixBatchView({
  entry,
  mixBatchDetail,
  onClose,
  formatDisplayDate,
  mixBatchSources,
  onNavigate,
}: {
  entry: DaybookEntry;
  mixBatchDetail: MixBatchDetail | null | undefined;
  onClose: () => void;
  formatDisplayDate: DisplayDate;
  mixBatchSources: MixBatchSource[];
  onNavigate: Navigate;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const mb = mixBatchDetail;
  const totalKg = mb ? apiNumber(mb.totalWeightKg || "0") : 0;
  const totalCost = mb ? apiNumber(mb.totalCost || "0") : 0;
  const costPerKg = mb ? apiNumber(mb.costPerKg || "0") : 0;

  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>{t("factory-books.mixBatchDetails")}</DialogTitle>
          <Badge variant="warning">
            {entry.txType === "MIX_BATCH_TOPUP" ? t("factory-books.topUp") : t("factory-books.mixBatchCreated")}
          </Badge>
        </div>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {/* Batch summary card */}
        <div className="rounded-md border p-4 space-y-3">
          {!mb ? (
            <LoadingState
              title={t("factory-books.loadingBatchDetails")}
              className="min-h-0 border-0 bg-transparent p-0 sm:p-0"
            />
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="font-semibold text-base font-mono">{mb.batchCode}</p>
                  {mb.name && <p className="text-sm text-muted-foreground mt-0.5">{mb.name}</p>}
                  {mb.operatorUser && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {tNode("factory-books.operator", { operatorUser: mb.operatorUser })}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs">
                    {mb.status}
                  </Badge>
                  <OpenButton onClose={onClose} onNavigate={onNavigate} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
                  <p className="text-xs text-muted-foreground">{t("factory-books.totalWeight")}</p>
                  <p className="font-semibold font-mono">
                    {tNode("factory-books.kg3", { totalKg: formatNumber(totalKg) })}
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
                  <p className="text-xs text-muted-foreground">{t("factory-books.totalCost")}</p>
                  <p className="font-semibold font-mono">
                    <ViewUsd value={totalCost} precision={[0, 2]} />
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
                  <p className="text-xs text-muted-foreground">{t("factory-books.costKg2")}</p>
                  <p className="font-semibold font-mono">
                    <ViewUsd value={costPerKg} precision={[0, 2]} />
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        <MixBatchSourcesTable mixBatchSources={mixBatchSources} />
      </div>
    </>
  );
}

function OpenButton({ onClose, onNavigate }: { onClose: () => void; onNavigate: Navigate }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <Button
      size="sm"
      variant="default"
      onClick={() => {
        onClose();
        onNavigate(`/factory/mix-batches`);
      }}
      data-testid="button-open-mix-batch"
    >
      {t("factory-books.open")}
    </Button>
  );
}
