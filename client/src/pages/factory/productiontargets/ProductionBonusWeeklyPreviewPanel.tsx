import { useEffect, useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarRange, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import {
  ProductionBonusWeeklyPreviewPanelSection1,
  type PreviewResponse,
  type Decision,
  type ReviewsResponse,
} from "./ProductionBonusWeeklyPreviewPanelSection1";

const endpoint = "/api/factory/production-target-bonuses/weekly-preview";
const reviewsEndpoint = "/api/factory/production-target-bonuses/weekly-reviews";
async function fetchReviews(weekOf: string): Promise<ReviewsResponse> {
  const response = await factoryApiRequest("GET", reviewsEndpoint + "?" + new URLSearchParams({ weekOf }));
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message || "Cannot load weekly bonus decisions");
  }
  return response.json() as Promise<ReviewsResponse>;
}
async function load(weekOf: string): Promise<PreviewResponse> {
  const response = await factoryApiRequest("GET", endpoint + "?" + new URLSearchParams({ weekOf }).toString());
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || "Could not calculate weekly flat bonus preview");
  }
  return response.json() as Promise<PreviewResponse>;
}

/** Phase 14 immutable review decisions; payments and posting are intentionally unavailable. */
export function ProductionBonusWeeklyPreviewPanel({ initialDate }: { initialDate: string }) {
  const [weekOf, setWeekOf] = useState(initialDate);
  const [decision, setDecision] = useState<{ workerId: number; status: Decision } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  useEffect(() => setWeekOf(initialDate), [initialDate]);
  const valid = isBonusCategoryDate(weekOf);
  const { data, error, isLoading } = useQuery<PreviewResponse>({
    queryKey: [endpoint, weekOf],
    queryFn: () => load(weekOf),
    enabled: valid,
  });
  const { data: reviewed, error: reviewsError } = useQuery<ReviewsResponse>({
    queryKey: [reviewsEndpoint, weekOf],
    queryFn: () => fetchReviews(weekOf),
    enabled: valid,
  });
  const reviewsByWorker = new Map((reviewed?.reviews ?? []).map((row) => [row.workerId, row]));
  const selectedWorker = data?.workers.find((row) => row.workerId === decision?.workerId);
  const saveDecision = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!decision || !selectedWorker?.reviewToken || !data) throw new Error("Refresh the weekly proposal");
      const response = await factoryApiRequest("POST", reviewsEndpoint + "/decide", {
        weekStart: data.weekStart,
        workerId: decision.workerId,
        decision: decision.status,
        expectedAmount: selectedWorker.proposedBonusUsd,
        reviewToken: selectedWorker.reviewToken,
        confirm: true,
        note: reviewNote,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.message || "Cannot review weekly bonus");
      }
      return response.json() as Promise<{ replayed: boolean }>;
    },
    onSuccess: (outcome) => {
      toast({
        title: outcome.replayed ? "Weekly review already recorded" : "Weekly bonus reviewed",
        description: "Immutable decision recorded. No payment or accounting voucher was created.",
      });
      setDecision(null);
      setReviewNote("");
      void queryClient.invalidateQueries({ queryKey: [reviewsEndpoint] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/weekly-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/checkout"] });
      void queryClient.invalidateQueries({ queryKey: [endpoint] });
    },
    onError: (cause: Error) =>
      toast({
        title: "Weekly review not saved",
        description: cause.message,
        variant: "destructive",
      }),
  });
  const totalEligible =
    data?.workers.filter((worker) => worker.eligible && !reviewsByWorker.has(worker.workerId)).length ?? 0;
  return (
    <details className="rounded-lg border bg-muted/10" data-testid="production-bonus-weekly-preview">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
        <CalendarRange className="mr-2 inline h-4 w-4" /> Weekly flat bonus — eligibility and review
      </summary>
      <div className="space-y-3 border-t px-4 py-4">
        <p className="text-xs text-muted-foreground">
          A worker earns the same fixed bonus for 1 or 30 extra bales above their total weekly target. Linked production
          is credited once per worker; category changes are combined, not paid separately. An absent day with no
          production is excluded from that worker's target. Only a completed Monday–Sunday week with frozen, reconciled
          production evidence can qualify. Confirming a review locks the proposed amount. A review is not a payment.
        </p>
        <label className="block space-y-1 text-xs text-muted-foreground">
          Select a date in the week
          <Input
            type="date"
            aria-label="Weekly flat bonus preview date"
            className="w-[170px]"
            value={weekOf}
            onChange={(event) => setWeekOf(event.target.value)}
          />
        </label>
        {!valid && (
          <p role="alert" className="text-sm text-destructive">
            Choose a valid date.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {(error as Error).message}
          </p>
        )}
        {reviewsError && (
          <p role="alert" className="text-sm text-destructive">
            {(reviewsError as Error).message}
          </p>
        )}
        {isLoading && (
          <p className="text-sm text-muted-foreground">
            <Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Checking finalized weekly evidence…
          </p>
        )}
        {data && (
          <ProductionBonusWeeklyPreviewPanelSection1
            data={data}
            totalEligible={totalEligible}
            reviewsByWorker={reviewsByWorker}
            recordChanges={recordChanges}
            reviewed={reviewed}
            reviewsError={reviewsError}
            setReviewNote={setReviewNote}
            setDecision={setDecision}
            decision={decision}
            saveDecision={saveDecision}
            selectedWorker={selectedWorker}
            reviewNote={reviewNote}
          />
        )}
      </div>
    </details>
  );
}
