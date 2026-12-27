import { formatOrDash } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import { FileClock, Loader2, RotateCcw, UnlockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  errorMessage,
  useFactoryLoadingDispatchLifecycleState,
  type Props,
} from "./useFactoryLoadingDispatchLifecycleState";
import { FactoryLoadingDispatchLifecycleDispatchLifecycle } from "./FactoryLoadingDispatchLifecycleDispatchLifecycle";
import { LoadingState } from "@/components/ui/page-state";
import { FactoryDispatchCloseExcelDialog } from "./FactoryDispatchCloseExcelDialog";
import { FactoryLoadingDispatchLifecycleDialog } from "./FactoryLoadingDispatchLifecycleDialog";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export default function FactoryLoadingDispatchLifecycle(props: Props & { compact?: boolean }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const {
    canClose,
    canConfirmEnd,
    capabilities,
    closeOpen,
    closures,
    companyId,
    discrepancyReason,
    dispatchId,
    downloadTarget,
    dismissDownload,
    endMutation,
    formatDisplayDateTime,
    frozen,
    frozenClosureId,
    hasApproval,
    history,
    issues,
    latest,
    navigate,
    orderId,
    preview,
    previewUrl,
    reopenMutation,
    reopenOpen,
    s,
    setCloseOpen,
    setDiscrepancyReason,
    setFrozenClosureId,
    setReopenOpen,
    setShowHistory,
    showHistory,
    status,
    supervisory,
  } = useFactoryLoadingDispatchLifecycleState(props);

  return (
    <>
      <FactoryLoadingDispatchLifecycleDispatchLifecycle
        compact={props.compact}
        canClose={canClose}
        capabilities={capabilities}
        closures={closures}
        companyId={companyId}
        dispatchId={dispatchId}
        formatDisplayDateTime={formatDisplayDateTime}
        history={history}
        latest={latest}
        navigate={navigate}
        orderId={orderId}
        previewUrl={previewUrl}
        setCloseOpen={setCloseOpen}
        setDiscrepancyReason={setDiscrepancyReason}
        setFrozenClosureId={setFrozenClosureId}
        setReopenOpen={setReopenOpen}
        setShowHistory={setShowHistory}
        showHistory={showHistory}
        status={status}
      />

      <FactoryLoadingDispatchLifecycleDialog
        canConfirmEnd={canConfirmEnd}
        closeOpen={closeOpen}
        discrepancyReason={discrepancyReason}
        dispatchId={dispatchId}
        endMutation={endMutation}
        hasApproval={hasApproval}
        issues={issues}
        navigate={navigate}
        orderId={orderId}
        preview={preview}
        s={s}
        setCloseOpen={setCloseOpen}
        setDiscrepancyReason={setDiscrepancyReason}
        supervisory={supervisory}
      />

      {downloadTarget &&
        downloadTarget.companyId === companyId &&
        downloadTarget.orderId === orderId &&
        downloadTarget.dispatchId === dispatchId && (
          <FactoryDispatchCloseExcelDialog target={downloadTarget} dismiss={dismissDownload} />
        )}

      <Dialog
        open={reopenOpen}
        onOpenChange={(v) => {
          if (!reopenMutation.isPending) setReopenOpen(v);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5" /> {t("factory-loading.reopenDispatch")}
            </DialogTitle>
            <DialogDescription>{t("factory-loading.reopeningRestoresScanningAnd")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={reopenMutation.isPending} onClick={() => setReopenOpen(false)}>
              {t("factory-loading.cancel")}
            </Button>
            <Button
              disabled={!supervisory || reopenMutation.isPending}
              onClick={() => void reopenMutation.mutate()}
              data-testid="button-confirm-reopen-dispatch"
            >
              {reopenMutation.isPending ? (
                <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
              ) : (
                <UnlockKeyhole className="me-1.5 h-4 w-4" />
              )}
              {t("factory-loading.reopenTrip")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(frozenClosureId)}
        onOpenChange={(v) => {
          if (!v) setFrozenClosureId(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileClock className="h-5 w-5" /> {t("factory-loading.savedClosureComparison")}
            </DialogTitle>
            <DialogDescription>{t("factory-loading.historicalSnapshotAsIt")}</DialogDescription>
          </DialogHeader>
          {frozen.isPending && <LoadingState title={t("factory-loading.loadingSavedComparison")} />}
          {frozen.isError && (
            <ErrorText className="text-sm text-destructive-soft-foreground">{errorMessage(frozen.error)}</ErrorText>
          )}
          {frozenClosureId && frozen.data && (
            <div className="space-y-3">
              <p className="text-sm font-semibold">
                {tNode("factory-loading.closure", {
                  revision: frozen.data.revision,
                  closedByUsername: frozen.data.closedByUsername,
                  closedAt: formatDisplayDateTime(frozen.data.closedAt),
                })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">
                  {tNode("factory-loading.verified2", { fmt: formatOrDash(frozen.data.summary?.verifiedBales) })}
                </Badge>
                <Badge variant="secondary">
                  {tNode("factory-loading.expected3", { fmt: formatOrDash(frozen.data.summary?.expectedBales) })}
                </Badge>
                <Badge variant="secondary">
                  {tNode("factory-loading.missing2", { fmt: formatOrDash(frozen.data.summary?.missingBales) })}
                </Badge>
                <Badge variant="secondary">
                  {tNode("factory-loading.scannedKg2", { fmt: formatOrDash(frozen.data.summary?.verifiedWeightKg) })}
                </Badge>
              </div>
              {frozen.data.approvedWithDiscrepancies && (
                <p className="rounded-lg bg-warning-soft p-2 text-sm text-warning-soft-foreground">
                  {tNode("factory-loading.supervisorApproval", { discrepancyReason: frozen.data.discrepancyReason })}
                </p>
              )}
              <div className="max-h-[360px] overflow-auto rounded-lg border dark:border-slate-700 max-sm:max-h-none max-sm:overflow-visible">
                <MobileCardsTable className="w-full min-w-[500px] text-start text-xs">
                  <ArticleSection />
                  <tbody>
                    {frozen.data.comparison.articles.map((row) => (
                      <tr key={row.articleCode} className="border-t dark:border-slate-700">
                        <td className="px-3 py-2 font-mono">{row.articleCode}</td>
                        <td className="px-3 py-2 text-end">{formatOrDash(row.expectedQty)}</td>
                        <td className="px-3 py-2 text-end">{formatOrDash(row.scannedQty)}</td>
                        <td className="px-3 py-2 text-end">{formatOrDash(row.missingQty)}</td>
                        <td className="px-3 py-2 text-end">{formatOrDash(row.extraQty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </MobileCardsTable>
              </div>
              {(
                [
                  [t("factory-loading.missingExactReferences"), frozen.data.comparison.missingBales],
                  [t("factory-loading.unexpectedReferences"), frozen.data.comparison.unexpectedBales],
                  [t("factory-loading.crossTripDifferences"), frozen.data.comparison.crossTripBales],
                ] as const
              ).map(([title, rows]) =>
                rows.length ? (
                  <div className="space-y-1" key={title}>
                    <h4 className="text-xs font-semibold">
                      {title} ({rows.length})
                    </h4>
                    <p className="max-h-32 overflow-y-auto rounded-md bg-muted p-2 font-mono text-xs">
                      {rows.map((row) => row.baleReference + " (" + row.articleCode + ")").join(" · ")}
                    </p>
                  </div>
                ) : null
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFrozenClosureId(null)}>
              {t("factory-loading.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ArticleSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <thead className="bg-muted">
      <tr>
        <th className="px-3 py-2">{t("factory-loading.article")}</th>
        <th className="px-3 py-2 text-end">{t("factory-loading.expected2")}</th>
        <th className="px-3 py-2 text-end">{t("factory-loading.scanned")}</th>
        <th className="px-3 py-2 text-end">{t("factory-loading.missing")}</th>
        <th className="px-3 py-2 text-end">{t("factory-loading.extra")}</th>
      </tr>
    </thead>
  );
}
