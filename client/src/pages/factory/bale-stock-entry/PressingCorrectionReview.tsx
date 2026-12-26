import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { History, RotateCcw, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  fetchPressingReport,
  type PressingDetailRow,
  type PressingReportResponse,
} from "../pressing-scanner/pressingReportClient";
import { ROOT, dateTime, type CorrectionEvent } from "./PressingCorrectionReviewHelpers";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

function explanation(error: unknown): string {
  return error instanceof Error ? error.message : factoryProductionText("factory-production.couldNotUpdatePressing");
}

/**
 * Supervisor-only interface. Server enforces company scope, role and
 * single active pressing confirmation per bale independently of this UI.
 */
export default function PressingCorrectionReview({
  companyId,
  userId,
  rows,
}: {
  companyId: number;
  userId: string;
  rows: PressingDetailRow[];
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { toast } = useToast();
  // View Only / Create Only roles can review scans but never void or return them.
  const recordChanges = useExistingRecordChangeAccess();
  const [filterRef, setFilterRef] = useState("");
  const [showAudit, setShowAudit] = useState(false);
  const [tab, setTab] = useState<"active" | "voided">("active");
  const correctionKey = [ROOT, "corrections", companyId, userId];
  // Voided bales remain directly returnable even when the main list is
  // filtered to active scans. Include them without requiring a status change.
  const active = useQuery<PressingReportResponse>({
    queryKey: [ROOT, "active", companyId, userId],
    queryFn: () =>
      fetchPressingReport({
        mode: "detailed",
        status: "active",
        page: 1,
        limit: 100,
      }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const voided = useQuery<PressingReportResponse>({
    queryKey: [ROOT, "voided", companyId, userId],
    queryFn: () =>
      fetchPressingReport({
        mode: "detailed",
        status: "voided",
        page: 1,
        limit: 100,
      }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const corrections = useQuery<CorrectionEvent[]>({
    queryKey: [...correctionKey, filterRef],
    enabled: showAudit,
    queryFn: async () => {
      const p = new URLSearchParams({ limit: "100" });
      if (filterRef.trim()) p.set("reference", filterRef.trim().toUpperCase());
      const response = await fetch(ROOT + "/corrections?" + p.toString(), {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(t("factory-production.unableToRetrievePressing"));
      return response.json();
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const mutation = useMutation({
    mutationFn: async ({ id, action }: { id: number; action: "void" | "restore" }) => {
      const response = await apiRequest("POST", ROOT + "/confirmations/" + id + "/" + action, {});
      return { action, data: (await response.json()) as { confirmationId: number; referenceNumber: string } };
    },
    onSuccess: async ({ action }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [ROOT, "data", companyId, userId] }),
        queryClient.invalidateQueries({ queryKey: [ROOT, "voided", companyId, userId] }),
        queryClient.invalidateQueries({ queryKey: [ROOT, "active", companyId, userId] }),
        queryClient.invalidateQueries({ queryKey: [ROOT, "options", companyId, userId] }),
        queryClient.invalidateQueries({ queryKey: [ROOT, "analytics"] }),
        queryClient.invalidateQueries({ queryKey: correctionKey }),
      ]);
      toast({
        title: action === "void" ? t("factory-production.scanDeletedFromTotals") : t("factory-production.baleReturned"),
        description:
          action === "void"
            ? t("factory-production.removedFromActiveBales")
            : t("factory-production.originalBaleKgWorker"),
      });
    },
    onError: (error) => {
      // A stale record may have been changed from another device.
      void queryClient.invalidateQueries({ queryKey: [ROOT, "data", companyId, userId] });
      void queryClient.invalidateQueries({ queryKey: [ROOT, "voided", companyId, userId] });
      void queryClient.invalidateQueries({ queryKey: [ROOT, "active", companyId, userId] });
      toast({
        title: t("factory-production.pressingChangeFailed"),
        description: explanation(error),
        variant: "destructive",
      });
    },
  });
  const archivedRows = (voided.data?.rows || []).filter((row): row is PressingDetailRow => "id" in row);
  const recentActiveRows = (active.data?.rows || []).filter((row): row is PressingDetailRow => "id" in row);
  const seen = new Set<number>();
  const currentRows = rows.filter((row) =>
    tab === "voided" ? !!row.voidedAt && row.canReturn !== false : !row.voidedAt
  );
  const recentRows = tab === "voided" ? archivedRows.filter((row) => row.canReturn !== false) : recentActiveRows;
  const visibleRows = [...currentRows, ...recentRows].filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });

  return (
    <Card data-testid="pressing-correction-review" className="mt-4">
      <ManagePressingScansCardHeader />
      <CardContent className="space-y-3">
        <ToggleGroup aria-label={t("factory-production.pressingScanStatus")}>
          <ToggleGroupItem pressed={tab === "active"} onClick={() => setTab("active")}>
            {t("factory-production.activeScans")}
          </ToggleGroupItem>
          <ToggleGroupItem pressed={tab === "voided"} onClick={() => setTab("voided")}>
            {t("factory-production.voidedBales")}
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="overflow-x-auto rounded-lg border">
          <MobileCardsTable className="w-full min-w-[540px] text-sm">
            <ReferenceSection />
            <tbody>
              {visibleRows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2">{r.referenceNumber}</td>
                  <td className="p-2">#{r.id}</td>
                  <td className="p-2">{r.machineName}</td>
                  <td className="p-2">{dateTime(r.confirmedAt)}</td>
                  <td className="p-2">
                    {r.voidedAt ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={mutation.isPending || !recordChanges.allowed}
                        title={recordChanges.reason ?? undefined}
                        aria-label={t("factory-production.returnVoidedBale", {
                          referenceNumber: String(r.referenceNumber),
                        })}
                        onClick={() => mutation.mutate({ id: r.id, action: "restore" })}
                      >
                        <RotateCcw className="me-1 h-4 w-4" />
                        {t("factory-production.return")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={mutation.isPending || !recordChanges.allowed}
                        title={
                          recordChanges.reason ??
                          t("factory-production.deleteScan", { referenceNumber: String(r.referenceNumber) })
                        }
                        aria-label={t("factory-production.deletePressingScan", {
                          referenceNumber: String(r.referenceNumber),
                        })}
                        onClick={() => mutation.mutate({ id: r.id, action: "void" })}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td className="p-3 text-center text-muted-foreground" colSpan={5}>
                    {t("factory-production.noPressingScansTo")}
                  </td>
                </tr>
              )}
            </tbody>
          </MobileCardsTable>
        </div>
        {(active.isLoading || voided.isLoading) && (
          <p className="text-xs text-muted-foreground">{t("factory-production.loadingRecentBales")}</p>
        )}
        {(active.isError || voided.isError) && (
          <ErrorText role="alert" className="text-xs text-destructive">
            {t("factory-production.somePressingScansCould")}
          </ErrorText>
        )}
        <p className="text-xs text-muted-foreground">{t("factory-production.showingUpTo100")}</p>
        <div className="flex flex-wrap gap-2 items-center">
          <Button size="sm" variant="outline" onClick={() => setShowAudit((x) => !x)}>
            <History className="me-2 h-4 w-4" />
            {tNode("factory-production.audit", {
              value: showAudit ? t("factory-production.hide") : t("factory-production.show"),
            })}
          </Button>
          {showAudit && (
            <SearchField
              wrapperClassName="w-full sm:max-w-[250px]"
              value={filterRef}
              placeholder={t("factory-production.filterByBaleReference")}
              onValueChange={setFilterRef}
            />
          )}
        </div>
        {showAudit && (
          <div className="space-y-2">
            {corrections.isLoading && <p className="text-sm">{t("factory-production.loadingAuditEvents")}</p>}
            {corrections.isError && (
              <ErrorText role="alert" className="text-sm text-destructive">
                {explanation(corrections.error)}
              </ErrorText>
            )}
            {corrections.data?.map((entry) => (
              <div key={entry.id} className="rounded-md border p-2 text-sm">
                <p>
                  <strong>
                    {entry.action === "VOID"
                      ? t("factory-production.deletedFromTotals")
                      : t("factory-production.returnedReScanned")}
                  </strong>
                  {` ${t("factory-production.original", { confirmationId: String(entry.confirmationId) })}`}
                  {entry.replacementConfirmationId &&
                    ` ${t("factory-production.replacement", { replacementConfirmationId: String(entry.replacementConfirmationId) })}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dateTime(entry.createdAt)}
                  {` ${t("factory-production.supervisor", { supervisorDisplayName: String(entry.supervisorDisplayName?.trim() || t("factory-production.displayNameNotSet")) })}`}
                </p>
                <p className="text-sm">{entry.reason}</p>
              </div>
            ))}
            {corrections.data?.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("factory-production.noCorrectionRecordsMatch")}</p>
            )}
            <p className="text-xs text-muted-foreground">{t("factory-production.latest100PermanentAudit")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ReferenceSection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <thead className="bg-muted text-start">
      <tr>
        <th className="p-2">{t("factory-production.reference")}</th>
        <th className="p-2">{t("factory-production.record")}</th>
        <th className="p-2">{t("factory-production.machine")}</th>
        <th className="p-2">{t("factory-production.serverTimeBeirut")}</th>
        <th className="p-2">{t("factory-production.action")}</th>
      </tr>
    </thead>
  );
}

function ManagePressingScansCardHeader() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <CardHeader className="pb-2">
      <CardTitle className="flex items-center gap-2 text-base">
        <ShieldCheck className="h-5 w-5" />
        {t("factory-production.managePressingScans")}
      </CardTitle>
      <p className="text-xs text-muted-foreground">{t("factory-production.clickXToRemove")}</p>
    </CardHeader>
  );
}
