import { formatOrDash } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryLoadingDispatchLifecycle.tsx to keep that module under the source-size cap.
import {
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  FileSearch,
  History,
  Loader2,
  LockKeyhole,
  UnlockKeyhole,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryStatusLabel } from "@shared/factoryStatusPresentation";
import { errorMessage, useFactoryLoadingDispatchLifecycleState } from "./useFactoryLoadingDispatchLifecycleState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage, factoryLoadingText } from "@/i18n/catalog/factory-loading";

export function FactoryLoadingDispatchLifecycleDispatchLifecycle({
  canClose,
  capabilities,
  closures,
  companyId,
  dispatchId,
  formatDisplayDateTime,
  history,
  latest,
  navigate,
  orderId,
  previewUrl,
  setCloseOpen,
  setDiscrepancyReason,
  setFrozenClosureId,
  setReopenOpen,
  setShowHistory,
  showHistory,
  status,
  compact = false,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchLifecycleState>,
  | "canClose"
  | "capabilities"
  | "closures"
  | "companyId"
  | "dispatchId"
  | "formatDisplayDateTime"
  | "history"
  | "latest"
  | "navigate"
  | "orderId"
  | "previewUrl"
  | "setCloseOpen"
  | "setDiscrepancyReason"
  | "setFrozenClosureId"
  | "setReopenOpen"
  | "setShowHistory"
  | "showHistory"
  | "status"
> & { compact?: boolean }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const renderHistory = createRenderHistory({ compact, setShowHistory, showHistory, t });
  const renderLockKeyhole = () => (
    <Button
      size="sm"
      className={compact ? "w-full justify-start" : undefined}
      variant={compact ? "outline" : "default"}
      onClick={() => {
        setDiscrepancyReason("");
        setCloseOpen(true);
        void queryClient.invalidateQueries({ queryKey: companyQueryKey(previewUrl, companyId) });
      }}
      data-testid="button-end-dispatch"
    >
      <LockKeyhole className="me-1.5 h-4 w-4" /> {t("factory-loading.endDispatch")}
    </Button>
  );
  return (
    <Card
      className={
        compact
          ? "border-0 bg-transparent shadow-none"
          : "border-blue-200 bg-white dark:border-blue-500/30 dark:bg-[hsl(var(--factory-hue)_53%_13%)]"
      }
      data-testid="dispatch-lifecycle"
    >
      <CardContent className={compact ? "space-y-2 p-0" : "space-y-3 p-4"}>
        {renderDispatchStatus(compact, status)}
        {renderClosureSummary(compact, status, latest, formatDisplayDateTime)}
        <div className={compact ? "flex flex-col gap-2" : "flex flex-wrap items-center gap-2"}>
          {canClose && renderLockKeyhole()}
          {status === "CLOSED" && capabilities["dispatch.reopen"] && (
            <ReopenButton compact={compact} setReopenOpen={setReopenOpen} />
          )}
          {renderHistory()}
        </div>
        {showHistory && (
          <div className="space-y-3 border-t pt-3 dark:border-slate-700">
            {history.isLoading && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingHistory")}
              </p>
            )}
            {history.isError && (
              <ErrorText className="text-xs text-destructive-soft-foreground">{errorMessage(history.error)}</ErrorText>
            )}
            {!history.isLoading && closures.length === 0 && (
              <p className="text-xs text-muted-foreground">{t("factory-loading.noClosuresYetThis")}</p>
            )}
            {closures.map((closure) => (
              <div key={String(closure.id)} className="space-y-2 rounded-lg border p-3 text-xs dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {tNode("factory-loading.closure2", {
                      revision: closure.revision,
                      closedByUsername: closure.closedByUsername,
                    })}
                  </span>
                  <Badge variant="outline">
                    {closure.reopenedAt ? t("factory-loading.reopened") : t("factory-loading.finalized")}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  {tNode("factory-loading.balesKg3", {
                    closedAt: formatDisplayDateTime(closure.closedAt),
                    fmt: formatOrDash(closure.summary?.verifiedBales),
                    fmt2: formatOrDash(closure.summary?.verifiedWeightKg),
                  })}
                </p>
                {closure.approvedWithDiscrepancies && (
                  <p className="text-warning-soft-foreground">
                    {tNode("factory-loading.approvedWithDiscrepancies", {
                      discrepancyReason: closure.discrepancyReason,
                    })}
                  </p>
                )}
                {closure.reopenedAt && (
                  <p className="text-blue-700 dark:text-sky-300">
                    {tNode("factory-loading.reopenedByOn", {
                      reopenedByUsername: closure.reopenedByUsername,
                      reopenedAt: formatDisplayDateTime(closure.reopenedAt),
                      reopenReason: closure.reopenReason,
                    })}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setFrozenClosureId(String(closure.id))}
                    data-testid={"button-view-closure-" + closure.id}
                  >
                    <FileSearch className="me-1 h-3.5 w-3.5" /> {t("factory-loading.viewSavedComparison")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      navigate(
                        "/factory/sales/loading/dispatch/" +
                          orderId +
                          "/" +
                          dispatchId +
                          "/report?closureId=" +
                          closure.id
                      )
                    }
                    data-testid={"button-print-closure-" + closure.id}
                  >
                    <FileClock className="me-1 h-3.5 w-3.5" /> {t("factory-loading.printSavedManifest")}
                  </Button>
                </div>
              </div>
            ))}
            {(history.data?.events?.length ?? 0) > 0 ? (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold">{t("factory-loading.recentDispatchActivity")}</h4>
                <div className="max-h-[250px] space-y-1.5 overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
                  {history.data?.events?.slice(0, 40).map((event) => (
                    <div
                      key={String(event.id)}
                      className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-2 text-xs dark:bg-[hsl(var(--factory-hue)_63%_11%)]"
                    >
                      <span className="font-medium">{event.eventType.replace(/_/g, " ")}</span>
                      <span className="text-muted-foreground">
                        {event.actorUsername} · {formatDisplayDateTime(event.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">{t("factory-loading.showingRecentActivityClosure")}</p>
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function renderClosureSummary(
  compact: boolean,
  status: string,
  latest: ReturnType<typeof useFactoryLoadingDispatchLifecycleState>["latest"],
  formatDisplayDateTime: (date: Date | string) => string
) {
  if (compact || status !== "CLOSED" || !latest) return null;
  const { verifiedBales, verifiedWeightKg } = latest.summary ?? {};
  return (
    <div className="space-y-1 rounded-lg bg-success-soft p-3 text-xs text-success-soft-foreground">
      <p className="flex items-center gap-1.5 font-semibold">
        <CheckCircle2 className="h-4 w-4" />{" "}
        <FactoryLoadingMessage k="factory-loading.completedBy" params={{ closedByUsername: latest.closedByUsername }} />
      </p>
      <p>
        <FactoryLoadingMessage
          k="factory-loading.closure3"
          params={{ closedAt: formatDisplayDateTime(latest.closedAt), revision: latest.revision }}
        />
      </p>
      <p>
        <FactoryLoadingMessage
          k="factory-loading.verifiedBalesKg"
          params={{ fmt: formatOrDash(verifiedBales), fmt2: formatOrDash(verifiedWeightKg) }}
        />
      </p>
      {latest.approvedWithDiscrepancies && (
        <p className="font-semibold">
          <FactoryLoadingMessage
            k="factory-loading.discrepancyApproval"
            params={{ discrepancyReason: latest.discrepancyReason }}
          />
        </p>
      )}
    </div>
  );
}

function renderDispatchStatus(compact: boolean, status: string) {
  return (
    !compact && (
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          {status === "CLOSED" ? (
            <LockKeyhole className="mt-0.5 h-5 w-5 text-success-soft-foreground" />
          ) : (
            <ClipboardCheck className="mt-0.5 h-5 w-5 text-blue-600" />
          )}
          <div>
            <h3 className="text-sm font-semibold">
              {status === "CLOSED" ? (
                <FactoryLoadingMessage k="factory-loading.dispatchCompleted" />
              ) : (
                <FactoryLoadingMessage k="factory-loading.dispatchFinalization" />
              )}
            </h3>
            {status !== "CLOSED" && (
              <p className="mt-1 text-xs text-muted-foreground">
                <FactoryLoadingMessage k="factory-loading.scanBalesThenEnd" />
              </p>
            )}
          </div>
        </div>
        {status !== "CLOSED" && <Badge variant="outline">{factoryStatusLabel("dispatch", status)}</Badge>}
      </div>
    )
  );
}

function createRenderHistory({
  compact,
  setShowHistory,
  showHistory,
  t,
}: {
  compact: boolean;
  setShowHistory: Dispatch<SetStateAction<boolean>>;
  showHistory: boolean;
  t: typeof factoryLoadingText;
}) {
  return () => (
    <Button
      size="sm"
      variant="outline"
      className={compact ? "w-full justify-start" : undefined}
      onClick={() => setShowHistory((v) => !v)}
      data-testid="button-dispatch-audit-history"
    >
      <History className="me-1.5 h-4 w-4" />{" "}
      {showHistory
        ? t("factory-loading.hideHistory")
        : compact
          ? t("factory-loading.tripHistory")
          : t("factory-loading.closureAuditHistory")}
    </Button>
  );
}

function ReopenButton({
  compact,
  setReopenOpen,
}: {
  compact: boolean;
  setReopenOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      className={compact ? "w-full justify-start" : undefined}
      onClick={() => {
        setReopenOpen(true);
      }}
      data-testid="button-reopen-dispatch"
    >
      <UnlockKeyhole className="me-1.5 h-4 w-4" /> {t("factory-loading.reopen")}
    </Button>
  );
}
