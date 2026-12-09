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
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 text-sm">
        <span className="font-medium">
          {data.weekStart} to {data.weekEnd}
        </span>
        <span>{data.dayCount} saved production days</span>
        <span>{data.totalCreditedBales} credited bales</span>
        <span>{totalEligible} eligible workers</span>
        <span className="font-semibold tabular-nums">USD {data.totalProposedBonusUsd} proposed</span>
        <Badge variant="secondary">Preview · not payable</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Selected method: {data.method === "weekly_flat" ? "Weekly flat bonus" : "Per extra bale (existing)"}
        {data.method === "weekly_flat" && " · USD " + data.flatBonusUsd + " per eligible worker per week"}. Settings
        version: {data.methodVersionId ?? "default"}.
      </p>
      {data.globalIssues.length > 0 && (
        <p role="alert" className="flex items-start gap-2 text-xs text-destructive">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          Weekly amounts are blocked: {data.globalIssues.map(formatReason).join(", ")}. Complete or reconcile the source
          evidence before attempting a future review.
        </p>
      )}
      <div className="overflow-x-auto rounded-md border">
        <MobileCardsTable className="w-full text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Worker</th>
              <th className="px-3 py-2 text-right">Weekly target</th>
              <th className="px-3 py-2 text-right">Credited</th>
              <th className="px-3 py-2 text-right">Extra</th>
              <th className="px-3 py-2 text-right">Flat bonus USD</th>
              <th className="px-3 py-2">Eligibility / review</th>
            </tr>
          </thead>
          <tbody>
            {data.workers.map((worker) => {
              const recorded = reviewsByWorker.get(worker.workerId);
              return (
                <tr key={worker.workerId} className="border-t align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium">{worker.workerName}</p>
                    <details className="mt-1 text-xs text-muted-foreground">
                      <summary className="cursor-pointer">Daily and category details</summary>
                      <div className="mt-1 space-y-1">
                        {worker.dayBreakdown.map((day) => (
                          <p key={day.date}>
                            {day.date}: {day.creditedBales} bales, target {day.targetBales ?? "none"}, {day.status}
                          </p>
                        ))}
                        <p>
                          Categories:{" "}
                          {worker.categories
                            .map((item) => item.categoryLabel + " (" + item.creditedBales + ")")
                            .join(", ") || "None"}
                        </p>
                      </div>
                    </details>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{worker.targetBales}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{worker.creditedBales}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{worker.extraBales}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {recorded?.amount ?? worker.proposedBonusUsd}
                  </td>
                  <td className="px-3 py-2">
                    {recorded ? (
                      <div>
                        <Badge variant="secondary">
                          {recorded.status === "approved" ? "Approved · see Payments" : "Rejected"}
                        </Badge>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {recorded.reviewedBy} · {new Date(recorded.reviewedAt).toLocaleString()}
                        </p>
                      </div>
                    ) : worker.eligible ? (
                      <Badge>Exceeds target · proposal</Badge>
                    ) : worker.blocked ? (
                      <Badge variant="destructive">Blocked</Badge>
                    ) : (
                      <Badge variant="secondary">Target not exceeded</Badge>
                    )}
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
                            Reject
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setReviewNote("");
                              setDecision({ workerId: worker.workerId, status: "approved" });
                            }}
                          >
                            Approve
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
                  No worker production found in the selected week.
                </td>
              </tr>
            )}
          </tbody>
        </MobileCardsTable>
      </div>
      {reviewed && reviewed.reviews.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {reviewed.reviews.length} immutable weekly review(s) recorded for this week. Approved means authorized;
          payment status is shown in Weekly Flat Bonus Payments.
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
            <AlertDialogTitle>
              Confirm weekly bonus {decision?.status === "approved" ? "approval" : "rejection"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {selectedWorker?.workerName ?? "Selected worker"} · week of {data.weekStart} · USD{" "}
              {selectedWorker?.proposedBonusUsd ?? "0.00"}. This is an immutable review, not a cash payment. The fee,
              target, credited bales, category breakdown and saved method version will be locked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="space-y-1 text-sm">
            Review note (optional)
            <Input
              aria-label="Weekly flat bonus review note"
              maxLength={500}
              value={reviewNote}
              onChange={(event) => setReviewNote(event.target.value)}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saveDecision.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!selectedWorker?.reviewToken || saveDecision.isPending}
              onClick={(event) => {
                event.preventDefault();
                saveDecision.mutate();
              }}
            >
              {saveDecision.isPending ? "Saving decision…" : "Confirm decision"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
