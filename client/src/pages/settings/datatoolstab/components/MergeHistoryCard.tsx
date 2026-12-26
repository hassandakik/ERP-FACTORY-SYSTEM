import { getErrorDetails } from "@shared/errorUtils";
/**
 * MergeHistoryCard — extracted sub-component.
 *
 * Extracted from DataToolsTab.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Loader2, AlertTriangle, RotateCcw } from "lucide-react";
import type { MergeLogEntry } from "../types";
import { MergeHistoryTable } from "./MergeHistoryTable";
import { RestoreMergedItemDialog } from "./RestoreMergedItemDialog";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

function UnmergeConfirmDialog({
  unmergeTarget,
  setUnmergeTarget,
  isUnmerging,
  onConfirm,
}: {
  unmergeTarget: MergeLogEntry | null;
  setUnmergeTarget: (target: MergeLogEntry | null) => void;
  isUnmerging: boolean;
  onConfirm: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <AlertDialog
      open={!!unmergeTarget}
      onOpenChange={(open) => {
        if (!open) setUnmergeTarget(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("settings-data-tools.unmergeThisItem")}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                {tNode("settings-data-tools.thisWillRestoreAs", {
                  mergedItemName: <strong>{unmergeTarget?.mergedItemName}</strong>,
                })}
              </p>
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{t("settings-data-tools.anySellingPricesThat")}</AlertDescription>
              </Alert>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isUnmerging} data-testid="button-unmerge-cancel">
            {t("settings-data-tools.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction onClick={voidAsync(onConfirm)} disabled={isUnmerging} data-testid="button-unmerge-confirm">
            {isUnmerging ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("settings-data-tools.unmerging")}
              </>
            ) : (
              settingsDataToolsText("settings-data-tools.yesUnmerge")
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** What restoring the item does. */
function RestoreItemHeading({ historicalRestoreTarget }: { historicalRestoreTarget: MergeLogEntry | null }) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{t("settings-data-tools.restoreThisItem")}</AlertDialogTitle>
      <AlertDialogDescription asChild>
        <div className="space-y-3">
          <p>
            {tNode("settings-data-tools.thisWillRestoreAs2", {
              mergedItemName: <strong>{historicalRestoreTarget?.mergedItemName}</strong>,
              mergedItemCode: historicalRestoreTarget?.mergedItemCode,
            })}
          </p>
          <p className="text-sm">
            {tNode("settings-data-tools.theItemWillReappear", {
              keptItemName: <strong>{historicalRestoreTarget?.keptItemName}</strong>,
            })}
          </p>
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {tNode("settings-data-tools.becauseThisMergeHappened", {
                strong: <strong>{t("settings-data-tools.cannotBeRestoredAutomatically")}</strong>,
                mergedItemName: <strong>{historicalRestoreTarget?.mergedItemName}</strong>,
                keptItemName: <strong>{historicalRestoreTarget?.keptItemName}</strong>,
              })}
            </AlertDescription>
          </Alert>
        </div>
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}

export function MergeHistoryCard({ embedded }: { embedded?: boolean }) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const [unmergeTarget, setUnmergeTarget] = useState<MergeLogEntry | null>(null);
  const [isUnmerging, setIsUnmerging] = useState(false);
  const [historicalRestoreTarget, setHistoricalRestoreTarget] = useState<MergeLogEntry | null>(null);
  const [isHistoricalRestoring, setIsHistoricalRestoring] = useState(false);

  const {
    data: logs = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<MergeLogEntry[]>({
    queryKey: ["/api/stock-items/merge-logs"],
  });

  const { data: historicalLogs = [], isLoading: historicalLoading } = useQuery<MergeLogEntry[]>({
    queryKey: ["/api/stock-items/merge-logs/historical"],
  });

  const allLogs = [...logs, ...historicalLogs].sort(
    (a, b) => new Date(b.mergedAt).getTime() - new Date(a.mergedAt).getTime()
  );

  async function handleUnmerge() {
    if (!unmergeTarget) return;
    setIsUnmerging(true);
    try {
      const res = await apiRequest("POST", `/api/stock-items/merge-logs/${unmergeTarget.id}/unmerge`, {});
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || settingsDataToolsText("settings-data-tools.unmergeFailed"));
      toast({ title: t("settings-data-tools.unmergeComplete"), description: data.message });
      setUnmergeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-items/merge-logs"] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
    } catch (err) {
      toast({
        title: t("settings-data-tools.unmergeFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsUnmerging(false);
    }
  }

  async function handleHistoricalRestore() {
    if (!historicalRestoreTarget) return;
    setIsHistoricalRestoring(true);
    try {
      const res = await apiRequest("POST", "/api/stock-items/merge-logs/historical-restore", {
        mergedItemId: historicalRestoreTarget.mergedItemId,
        keptItemId: historicalRestoreTarget.keptItemId,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || settingsDataToolsText("settings-data-tools.restoreFailed"));
      toast({ title: t("settings-data-tools.itemRestored"), description: data.message });
      setHistoricalRestoreTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-items/merge-logs/historical"] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
    } catch (err) {
      toast({
        title: t("settings-data-tools.restoreFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsHistoricalRestoring(false);
    }
  }

  const historyContent = (
    <MergeHistoryTable
      isLoading={isLoading}
      historicalLoading={historicalLoading}
      isError={isError}
      allLogs={allLogs}
      refetch={refetch}
      historicalLogs={historicalLogs}
      logs={logs}
      setHistoricalRestoreTarget={setHistoricalRestoreTarget}
      setUnmergeTarget={setUnmergeTarget}
    />
  );

  if (embedded)
    return (
      <>
        {historyContent}
        {/* Unmerge confirmation dialog */}
        <UnmergeConfirmDialog
          unmergeTarget={unmergeTarget}
          setUnmergeTarget={setUnmergeTarget}
          isUnmerging={isUnmerging}
          onConfirm={handleUnmerge}
        />

        {/* Historical restore confirmation dialog */}
        <RestoreMergedItemDialog
          historicalRestoreTarget={historicalRestoreTarget}
          setHistoricalRestoreTarget={setHistoricalRestoreTarget}
          isHistoricalRestoring={isHistoricalRestoring}
          handleHistoricalRestore={handleHistoricalRestore}
        />
      </>
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <RotateCcw className="h-4 w-4" />
          {t("settings-data-tools.mergeHistory")}
        </CardTitle>
        <CardDescription>{t("settings-data-tools.viewRecentItemMerges")}</CardDescription>
      </CardHeader>
      <CardContent>{historyContent}</CardContent>

      {/* Unmerge confirmation dialog */}
      <UnmergeConfirmDialog
        unmergeTarget={unmergeTarget}
        setUnmergeTarget={setUnmergeTarget}
        isUnmerging={isUnmerging}
        onConfirm={handleUnmerge}
      />

      {/* Historical restore confirmation dialog */}
      <AlertDialog
        open={!!historicalRestoreTarget}
        onOpenChange={(open) => {
          if (!open) setHistoricalRestoreTarget(null);
        }}
      >
        <AlertDialogContent>
          <RestoreItemHeading historicalRestoreTarget={historicalRestoreTarget} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isHistoricalRestoring} data-testid="button-hist-restore-cancel">
              {t("settings-data-tools.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={voidAsync(handleHistoricalRestore)}
              disabled={isHistoricalRestoring}
              data-testid="button-hist-restore-confirm"
            >
              {isHistoricalRestoring ? (
                <>
                  <Loader2 className="h-4 w-4 me-2 animate-spin" />
                  {t("settings-data-tools.restoring")}
                </>
              ) : (
                settingsDataToolsText("settings-data-tools.yesRestore")
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ── Reconcile OTW Names Card ──────────────────────────────────────────────────
