import { CodeLabel } from "@/components/CodeLabel";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle, RefreshCw, Trash2, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/PageHeader";
import { NEGATIVE_STOCK_FLAGS_URL, NegativeStockFlagsCard } from "@/components/NegativeStockFlagsCard";
import { getUnresolvedConflicts, resolveConflict, addToSyncQueue, type Conflict } from "@/lib/db";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { conflictCenterCatalog } from "@/i18n/catalog/conflict-center";
import { doneToast } from "@/lib/errorToast";

function formatTime(ts: number): string {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts));
}

function tryPrettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function ConflictCard({ conflict, onResolved }: { conflict: Conflict; onResolved: () => void }) {
  const { t } = useModuleTranslation(conflictCenterCatalog);
  const [expanded, setExpanded] = useState(false);
  const { toast } = useToast();

  const local = tryPrettyJson(conflict.localPayload);
  const server = tryPrettyJson(conflict.serverResponse);

  const handleAcceptServer = async () => {
    if (!conflict.id) return;
    await resolveConflict(conflict.id, "server");
    toast({ title: t("conflict-center.conflictResolved"), description: t("conflict-center.serverVersionAccepted") });
    onResolved();
  };

  const handleAcceptLocal = async () => {
    if (!conflict.id) return;
    // Re-queue the local payload so it gets synced again
    if (conflict.url) {
      try {
        await addToSyncQueue({
          idempotencyKey: `conflict-retry-${conflict.id}-${Date.now()}`,
          mode: "erp",
          entityType: conflict.entityType,
          operation: conflict.operation as "create" | "update" | "delete",
          payload: conflict.localPayload,
          url: conflict.url,
          method: conflict.method || "POST",
          companyId: null,
          locationId: null,
          tempId: null,
          description: `Conflict retry: ${conflict.entityType}`,
        });
      } catch {
        // Failure here is non-fatal and the surrounding flow continues deliberately.
      }
    }
    await resolveConflict(conflict.id, "local");
    toast(
      doneToast(
        t("conflict-center.conflictResolved"),
        conflict.url ? t("conflict-center.localVersionQueuedFor") : t("conflict-center.markedResolvedPleaseRe")
      )
    );
    onResolved();
  };

  const handleDiscard = async () => {
    if (!conflict.id) return;
    await resolveConflict(conflict.id, "server");
    toast({ title: t("conflict-center.discarded"), description: t("conflict-center.localChangeDiscarded") });
    onResolved();
  };

  return (
    <Card data-testid={`conflict-card-${conflict.id}`}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning-soft-foreground shrink-0" />
              {conflict.entityType}
              <Badge variant="outline" className="text-xs capitalize">
                <CodeLabel code={conflict.operation} />
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs">{formatTime(conflict.createdAt)}</CardDescription>
          </div>
          <ConflictActions
            conflict={conflict}
            handleAcceptLocal={handleAcceptLocal}
            handleAcceptServer={handleAcceptServer}
            handleDiscard={handleDiscard}
          />
        </div>

        {conflict.conflictReason && (
          <p className="text-xs text-muted-foreground mt-1 bg-muted/50 rounded-md px-2 py-1">
            {conflict.conflictReason}
          </p>
        )}
      </CardHeader>

      <CardContent className="pt-0">
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground px-0 gap-1"
          onClick={() => setExpanded((v) => !v)}
          data-testid={`btn-expand-conflict-${conflict.id}`}
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? t("conflict-center.hideDetails") : t("conflict-center.showDetails")}
        </Button>

        {expanded && (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">{t("conflict-center.yourLocalChange")}</p>
              <pre className="text-xs bg-muted rounded-md p-3 overflow-x-auto whitespace-pre-wrap break-all max-h-48 overflow-y-auto">
                {local}
              </pre>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">{t("conflict-center.serverResponse")}</p>
              <pre className="text-xs bg-muted rounded-md p-3 overflow-x-auto whitespace-pre-wrap break-all max-h-48 overflow-y-auto">
                {server}
              </pre>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function ConflictCenter() {
  const { t, tNode } = useModuleTranslation(conflictCenterCatalog);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const {
    data: conflicts = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Conflict[]>({
    queryKey: ["conflicts", "unresolved"],
    queryFn: () => getUnresolvedConflicts(),
    refetchInterval: visibleTabInterval(60_000),
  });

  const clearAllMutation = useMutation({
    mutationFn: async () => {
      const all = await getUnresolvedConflicts();
      await Promise.all(all.map((c) => (c.id ? resolveConflict(c.id, "server") : Promise.resolve())));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["conflicts"] });
      toast(doneToast(t("conflict-center.allConflictsDismissed"), t("conflict-center.allConflictsMarkedAs")));
    },
  });

  const handleResolved = () => {
    void queryClient.invalidateQueries({ queryKey: ["conflicts"] });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 sm:p-6">
      <PageHeader
        title={t("conflict-center.conflictCenter")}
        subtitle={t("conflict-center.reviewAndResolveSync")}
        icon={<AlertTriangle className="h-5 w-5" />}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void refetch();
            void queryClient.invalidateQueries({ queryKey: [NEGATIVE_STOCK_FLAGS_URL] });
          }}
          data-testid="btn-refresh-conflicts"
        >
          <RefreshCw className="h-3 w-3 me-1" />
          {t("conflict-center.refresh")}
        </Button>
        {conflicts.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => clearAllMutation.mutate()}
            disabled={clearAllMutation.isPending}
            data-testid="btn-dismiss-all-conflicts"
          >
            <Trash2 className="h-3 w-3 me-1" />
            {t("conflict-center.dismissAll")}
          </Button>
        )}
      </PageHeader>

      <NegativeStockFlagsCard />

      <Separator />

      {isLoading ? (
        <LoadingState title={t("conflict-center.loadingConflicts")} className="py-12" />
      ) : isError && conflicts.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("conflict-center.tryAgain")} className="py-12" />
      ) : conflicts.length === 0 ? (
        <div className="text-center py-16 space-y-3" data-testid="no-conflicts-message">
          <CheckCircle className="h-12 w-12 text-success-soft-foreground mx-auto" />
          <p className="text-lg font-medium">{t("conflict-center.noConflicts")}</p>
          <p className="text-sm text-muted-foreground">{t("conflict-center.allYourOfflineChanges")}</p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {tNode("conflict-center.unresolvedConflicts", { count: conflicts.length })}
          </p>
          {conflicts.map((conflict) => (
            <ConflictCard key={conflict.id} conflict={conflict} onResolved={handleResolved} />
          ))}
        </div>
      )}
    </div>
  );
}

function ConflictActions({
  conflict,
  handleAcceptLocal,
  handleAcceptServer,
  handleDiscard,
}: {
  conflict: Conflict;
  handleAcceptLocal: () => Promise<void>;
  handleAcceptServer: () => Promise<void>;
  handleDiscard: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(conflictCenterCatalog);
  return (
    <div className="flex gap-2 flex-wrap">
      <Button
        size="sm"
        variant="outline"
        onClick={voidAsync(handleAcceptServer)}
        data-testid={`btn-accept-server-${conflict.id}`}
      >
        {t("conflict-center.acceptServerVersion")}
      </Button>
      <Button
        size="sm"
        variant="default"
        onClick={voidAsync(handleAcceptLocal)}
        data-testid={`btn-accept-local-${conflict.id}`}
      >
        <RotateCcw className="h-3 w-3 me-1" />
        {t("conflict-center.retryLocalVersion")}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        onClick={voidAsync(handleDiscard)}
        data-testid={`btn-discard-${conflict.id}`}
        title={t("conflict-center.discardLocalChange")}
      >
        <Trash2 className="h-4 w-4 text-muted-foreground" />
      </Button>
    </div>
  );
}
