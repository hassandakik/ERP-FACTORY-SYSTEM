import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./ProductionBonusWeeklyPreviewPanel.tsx
import { ShieldAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
import { Badge } from "@/components/ui/badge";
import type { WeeklyFlatBonusProposal, WeeklyFlatWorkerProposal } from "@shared/productionTargetBonusWeeklyCalculation";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

type ReviewableWorker = WeeklyFlatWorkerProposal & { reviewToken: string | null };

export type PreviewResponse = Omit<WeeklyFlatBonusProposal, "workers"> & {
  workers: ReviewableWorker[];
  dayCount: number;
  note: string;
};

export type Decision = "approved" | "rejected";

interface RecordedReview {
  id: number;
  workerId: number;
  status: Decision;
  amount: string;
  reviewedBy: string;
  reviewedAt: string;
  methodVersionId: number;
  snapshotHash: string;
  snapshot: { workerName: string; targetBales: string; creditedBales: number };
}

export interface ReviewsResponse {
  weekStart: string;
  reviews: RecordedReview[];
}

const formatReason = (issue: string) => issue.replaceAll("_", " ").toLowerCase();

export function ProductionBonusWeeklyPreviewTable({
  data,
  totalEligible,
  reviewsByWorker,
  recordChanges,
  reviewed,
  reviewsError,
  setReviewNote,
  setDecision,
  decision,
  saveDecision,
  selectedWorker,
  reviewNote,
}: {
  data: PreviewResponse;
  totalEligible: number;
  reviewsByWorker: Map<number, RecordedReview>;
  recordChanges: ExistingRecordChangeAccess;
  reviewed: ReviewsResponse | undefined;
  reviewsError: Error | null;
  setReviewNote: Dispatch<SetStateAction<string>>;
  setDecision: Dispatch<SetStateAction<{ workerId: number; status: Decision } | null>>;
  decision: { workerId: number; status: Decision } | null;
  saveDecision: UseMutationResult<{ replayed: boolean }, Error, void, unknown>;
  selectedWorker: ReviewableWorker | undefined;
  reviewNote: string;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 text-sm">
        <span className="font-medium">
          {tNode("factory-production.to", { weekStart: data.weekStart, weekEnd: data.weekEnd })}
        </span>
        <span>{tNode("factory-production.savedProductionDays", { dayCount: data.dayCount })}</span>
        <span>{tNode("factory-production.creditedBales", { totalCreditedBales: data.totalCreditedBales })}</span>
        <span>{tNode("factory-production.eligibleWorkers", { totalEligible })}</span>
        <span className="font-semibold tabular-nums">
          {tNode("factory-production.usdProposed", { totalProposedBonusUsd: data.totalProposedBonusUsd })}
        </span>
        <Badge variant="secondary">{t("factory-production.previewNotPayable")}</Badge>
      </div>
      <SelectedMethodSettingsVersionNote data={data} />
      {data.globalIssues.length > 0 && (
        <ErrorText role="alert" className="flex items-start gap-2 text-xs text-destructive">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          {tNode("factory-production.weeklyAmountsAreBlocked", {
            globalIssues: data.globalIssues.map(formatReason).join(", "),
          })}
        </ErrorText>
      )}
      <div className="overflow-x-auto rounded-md border">
        <MobileCardsTable className="w-full text-sm">
          <WorkerSection />
          <tbody>
            {data.workers.map((worker) => {
              const recorded = reviewsByWorker.get(worker.workerId);
              return (
                <tr key={worker.workerId} className="border-t align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium">{worker.workerName}</p>
                    <details className="mt-1 text-xs text-muted-foreground">
                      <summary className="cursor-pointer">{t("factory-production.dailyAndCategoryDetails")}</summary>
                      <div className="mt-1 space-y-1">
                        {worker.dayBreakdown.map((day) => (
                          <p key={day.date}>
                            {tNode("factory-production.balesTarget", {
                              date: day.date,
                              creditedBales: day.creditedBales,
                              targetBales: day.targetBales ?? t("factory-production.none"),
                              status: day.status,
                            })}
                          </p>
                        ))}
                        <p>
                          {t("factory-production.categories")}{" "}
                          {worker.categories
                            .map((item) => item.categoryLabel + " (" + item.creditedBales + ")")
                            .join(", ") || t("factory-production.noneCapital")}
                        </p>
                      </div>
                    </details>
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">{worker.targetBales}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{worker.creditedBales}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{worker.extraBales}</td>
                  <td className="px-3 py-2 text-end font-semibold tabular-nums">
                    {recorded?.amount ?? worker.proposedBonusUsd}
                  </td>
                  <td className="px-3 py-2">
                    {renderWorkerReview(recorded, worker)}
                    {recordChanges.allowed &&
                      !recorded &&
                      worker.eligible &&
                      worker.reviewToken &&
                      reviewed &&
                      !reviewsError && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReviewNote("");
                              setDecision({ workerId: worker.workerId, status: "rejected" });
                            }}
                          >
                            {t("factory-production.reject")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setReviewNote("");
                              setDecision({ workerId: worker.workerId, status: "approved" });
                            }}
                          >
                            {t("factory-production.approve")}
                          </Button>
                        </div>
                      )}
                    {worker.reasons.length > 0 && (
                      <p className="mt-1 max-w-[260px] text-xs text-destructive">
                        {worker.reasons.map(formatReason).join(", ")}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
            {data.workers.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center text-muted-foreground">
                  {t("factory-production.noWorkerProductionFound")}
                </td>
              </tr>
            )}
          </tbody>
        </MobileCardsTable>
      </div>
      {reviewed && reviewed.reviews.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {tNode("factory-production.immutableWeeklyReviewS", { count: reviewed.reviews.length })}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{data.note}</p>
      <AlertDialog
        open={decision !== null}
        onOpenChange={(open) => {
          if (!open && !saveDecision.isPending) setDecision(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <ConfirmWeeklyBonusAlert decision={decision} />
            <AlertDialogDescription>
              {tNode("factory-production.weekOfUsdThis", {
                workerName: selectedWorker?.workerName ?? t("factory-production.selectedWorker"),
                weekStart: data.weekStart,
                proposedBonusUsd: selectedWorker?.proposedBonusUsd ?? "0.00",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="space-y-1 text-sm">
            {t("factory-production.reviewNoteOptional")}
            <Input
              aria-label={t("factory-production.weeklyFlatBonusReview")}
              maxLength={500}
              value={reviewNote}
              onChange={(event) => setReviewNote(event.target.value)}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saveDecision.isPending}>{t("factory-production.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!selectedWorker?.reviewToken || saveDecision.isPending}
              onClick={(event) => {
                event.preventDefault();
                saveDecision.mutate();
              }}
            >
              {saveDecision.isPending
                ? t("factory-production.savingDecision")
                : t("factory-production.confirmDecision")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SelectedMethodSettingsVersionNote({ data }: { data: PreviewResponse }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("factory-production.selectedMethodSettingsVersion", {
        value:
          data.method === "weekly_flat"
            ? t("factory-production.weeklyFlatBonus")
            : t("factory-production.perExtraBaleExisting"),
        value2:
          data.method === "weekly_flat" &&
          ` ${t("factory-production.usdPerEligibleWorker", { flatBonusUsd: String(data.flatBonusUsd) })}`,
        methodVersionId: data.methodVersionId ?? t("factory-production.default"),
      })}
    </p>
  );
}

function ConfirmWeeklyBonusAlert({ decision }: { decision: { workerId: number; status: Decision } | null }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <AlertDialogTitle>
      {tNode("factory-production.confirmWeeklyBonus", {
        value: decision?.status === "approved" ? t("factory-production.approval") : t("factory-production.rejection"),
      })}
    </AlertDialogTitle>
  );
}

function renderWorkerReview(recorded: RecordedReview | undefined, worker: ReviewableWorker) {
  return recorded ? (
    <div>
      <Badge variant="secondary">
        {recorded.status === "approved" ? (
          <FactoryProductionMessage k="factory-production.approvedSeePayments" />
        ) : (
          <FactoryProductionMessage k="factory-production.rejected" />
        )}
      </Badge>
      <p className="mt-1 text-xs text-muted-foreground">
        {recorded.reviewedBy} · {new Date(recorded.reviewedAt).toLocaleString()}
      </p>
    </div>
  ) : worker.eligible ? (
    <Badge>
      <FactoryProductionMessage k="factory-production.exceedsTargetProposal" />
    </Badge>
  ) : worker.blocked ? (
    <Badge variant="destructive">
      <FactoryProductionMessage k="factory-production.blocked" />
    </Badge>
  ) : (
    <Badge variant="secondary">
      <FactoryProductionMessage k="factory-production.targetNotExceeded" />
    </Badge>
  );
}

function WorkerSection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <thead className="bg-muted/40 text-start">
      <tr>
        <th className="px-3 py-2">{t("factory-production.worker")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.weeklyTarget")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.credited")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.extra")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.flatBonusUsd")}</th>
        <th className="px-3 py-2">{t("factory-production.eligibilityReview")}</th>
      </tr>
    </thead>
  );
}
