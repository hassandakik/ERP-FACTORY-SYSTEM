import { ErrorText } from "@/components/error-help/ErrorText";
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
  ProductionBonusWeeklyPreviewTable,
  type PreviewResponse,
  type Decision,
  type ReviewsResponse,
} from "./ProductionBonusWeeklyPreviewTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

const endpoint = "/api/factory/production-target-bonuses/weekly-preview";
const reviewsEndpoint = "/api/factory/production-target-bonuses/weekly-reviews";
async function fetchReviews(weekOf: string): Promise<ReviewsResponse> {
  const response = await factoryApiRequest("GET", reviewsEndpoint + "?" + new URLSearchParams({ weekOf }));
  return response.json() as Promise<ReviewsResponse>;
}
async function load(weekOf: string): Promise<PreviewResponse> {
  const response = await factoryApiRequest("GET", endpoint + "?" + new URLSearchParams({ weekOf }).toString());
  return response.json() as Promise<PreviewResponse>;
}

/** Phase 14 immutable review decisions; payments and posting are intentionally unavailable. */
export function ProductionBonusWeeklyPreviewPanel({ initialDate }: { initialDate: string }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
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
      if (!decision || !selectedWorker?.reviewToken || !data)
        throw new Error(t("factory-production.refreshTheWeeklyProposal"));
      const response = await factoryApiRequest("POST", reviewsEndpoint + "/decide", {
        weekStart: data.weekStart,
        workerId: decision.workerId,
        decision: decision.status,
        expectedAmount: selectedWorker.proposedBonusUsd,
        reviewToken: selectedWorker.reviewToken,
        confirm: true,
        note: reviewNote,
      });
      return response.json() as Promise<{ replayed: boolean }>;
    },
    onSuccess: (outcome) => {
      toast({
        title: outcome.replayed
          ? t("factory-production.weeklyReviewAlreadyRecorded")
          : t("factory-production.weeklyBonusReviewed"),
        description: t("factory-production.immutableDecisionRecordedNo"),
      });
      setDecision(null);
      setReviewNote("");
      void queryClient.invalidateQueries({ queryKey: [reviewsEndpoint] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/weekly-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/checkout"] });
      void queryClient.invalidateQueries({ queryKey: [endpoint] });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.weeklyReviewNotSaved") }),
  });
  const totalEligible =
    data?.workers.filter((worker) => worker.eligible && !reviewsByWorker.has(worker.workerId)).length ?? 0;
  return (
    <details className="rounded-lg border bg-muted/10" data-testid="production-bonus-weekly-preview">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
        <CalendarRange className="me-2 inline h-4 w-4" /> {t("factory-production.weeklyFlatBonusEligibility")}
      </summary>
      <div className="space-y-3 border-t px-4 py-4">
        <p className="text-xs text-muted-foreground">{t("factory-production.aWorkerEarnsThe")}</p>
        <label className="block space-y-1 text-xs text-muted-foreground">
          {t("factory-production.selectADateIn")}
          <Input
            type="date"
            aria-label={t("factory-production.weeklyFlatBonusPreview")}
            className="w-full sm:w-[170px]"
            value={weekOf}
            onChange={(event) => setWeekOf(event.target.value)}
          />
        </label>
        {!valid && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("factory-production.chooseAValidDate")}
          </ErrorText>
        )}
        {error && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {(error as Error).message}
          </ErrorText>
        )}
        {reviewsError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {(reviewsError as Error).message}
          </ErrorText>
        )}
        {isLoading && (
          <p className="text-sm text-muted-foreground">
            <Loader2 className="me-2 inline h-4 w-4 animate-spin" />{" "}
            {t("factory-production.checkingFinalizedWeeklyEvidenc")}
          </p>
        )}
        {data && (
          <ProductionBonusWeeklyPreviewTable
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
