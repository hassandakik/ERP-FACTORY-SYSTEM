import { interfaceLocale } from "@/lib/format/formatSettings";
import { ErrorText } from "@/components/error-help/ErrorText";
import { Link } from "wouter";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
/**
 * Compact Phase 11 action for the SP Reports page.
 *
 * The report date range chooses the month, while the server remains the source
 * of truth for readiness, totals, and the final accounting posting.
 */
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  MONTHLY_CLOSE_CONFIRMATION,
  PHASE11_CLOSE,
  PHASE11_READINESS,
  type CompanyKey,
  type MutationResult,
  type Phase11Readiness,
} from "./contracts";
import { ReadinessState, errorMessage, makeRequestId, money, readJson, useReadinessInvalidation } from "./shared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog, SpMessage, type SpMessageKey } from "@/i18n/catalog/sp";

function monthLabel(periodMonth: string): string {
  const [year, month] = periodMonth.split("-").map(Number);
  if (!year || !month) return periodMonth;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(interfaceLocale(), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Where the split was posted: the journal voucher, or the ledger when the server named none. */
function splitPostedText(
  t: ReturnType<typeof useModuleTranslation<SpMessageKey>>["t"],
  periodMonth: string,
  voucher: MutationResult["voucher"]
) {
  const reference = voucher?.voucherNumber ?? voucher?.id;
  return reference
    ? t("sp.splitPosted", { periodMonth, voucher: String(reference) })
    : t("sp.splitPostedInLedger", { periodMonth });
}

/** Which date to choose. */
function CloseDateHint() {
  return (
    <p className="text-sm text-muted-foreground" data-testid="sp-quick-close-date-hint">
      <SpMessage k="sp.chooseValidSplitDates" />
    </p>
  );
}

export function QuickMonthlyClose({ periodMonth, companyKey }: { periodMonth: string; companyKey: CompanyKey }) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const queryClient = useQueryClient();
  const invalidateReadiness = useReadinessInvalidation();
  const [reviewedPlan, setReviewedPlan] = useState<Phase11Readiness["plan"]>();
  const [requestId, setRequestId] = useState(() => makeRequestId("gc-p11"));
  const [postedVoucher, setPostedVoucher] = useState<MutationResult["voucher"] | null>(null);

  const validMonth = /^\d{4}-\d{2}$/.test(periodMonth);
  const readinessUrl = `${PHASE11_READINESS}?periodMonth=${encodeURIComponent(periodMonth)}`;
  const readinessQuery = useQuery<Phase11Readiness>({
    queryKey: [readinessUrl, companyKey],
    queryFn: () => readJson<Phase11Readiness>(readinessUrl),
    enabled: validMonth,
    retry: false,
  });

  useEffect(() => {
    setReviewedPlan(undefined);
    setPostedVoucher(null);
    setRequestId(makeRequestId("gc-p11"));
  }, [periodMonth, companyKey]);

  const phase11 = readinessQuery.data;
  const { canOpen, reviewCurrent } = monthlyReview(phase11, periodMonth, companyKey, readinessQuery, reviewedPlan);

  const closeMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!reviewCurrent) throw new Error(t("sp.reviewCurrentSplit"));
      const response = await apiRequest("POST", PHASE11_CLOSE, {
        periodMonth,
        clientRequestId: requestId,
        idempotencyKey: requestId,
        reference: `Monthly profit split for ${periodMonth}`,
        reason: `Monthly profit split for ${periodMonth}`,
        confirmation: MONTHLY_CLOSE_CONFIRMATION,
      });
      return (await response.json()) as MutationResult;
    },
    onSuccess: (result) => {
      setPostedVoucher(result.voucher ?? null);
      setReviewedPlan(undefined);
      setRequestId(makeRequestId("gc-p11"));
      invalidateReadiness();
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/profit-splits"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/report/profit"] });
      // Keep the report's period visibly current after the server closes it.
      void readinessQuery.refetch();
      toast({
        title: t("sp.monthlyCloseFinalized"),
        description: splitPostedText(t, periodMonth, result.voucher),
      });
    },
    onError: (error: ClientErrorLike) => {
      toast({
        title: t("sp.monthlyCloseFailed"),
        description: errorMessage(error),
        variant: "destructive",
      });
    },
  });

  if (!validMonth) {
    return <CloseDateHint />;
  }

  return (
    <>
      <div className="space-y-3" data-testid="sp-quick-monthly-close">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{t("sp.splitSelectedMonth", { month: monthLabel(periodMonth) })}</p>
            <p className="text-xs text-muted-foreground">{t("sp.splitUsesPostedLedger")}</p>
          </div>
          {recordChanges.allowed && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReviewedPlan(phase11?.plan)}
              disabled={!canOpen || closeMutation.isPending}
              data-testid="button-sp-split-selected-month"
            >
              {closeMutation.isPending ? (
                <Loader2 className="me-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <CalendarCheck2 className="me-1 h-3.5 w-3.5" />
              )}
              {t("sp.split")}
            </Button>
          )}
        </div>

        <ReadinessState
          loading={readinessQuery.isLoading}
          error={readinessQuery.error}
          ready={phase11?.ready === true}
          readyText={t("sp.monthReadyForSplit")}
          blockedText={phase11?.alreadyClosed ? t("sp.monthAlreadySplit") : t("sp.monthNotReadyToSplit")}
        />

        {phase11?.plan && <MonthlyClosePlan plan={phase11.plan} />}

        {postedVoucher?.id || phase11?.voucher?.id ? (
          <Link
            href={`/voucher-detail/${postedVoucher?.id || phase11?.voucher?.id}`}
            className="text-sm font-medium underline underline-offset-2"
            data-testid="link-sp-monthly-close-journal"
          >
            {tNode("sp.journalVoucher", {
              voucherNumber:
                postedVoucher?.voucherNumber ||
                phase11?.voucher?.voucherNumber ||
                `#${postedVoucher?.id || phase11?.voucher?.id}`,
            })}
          </Link>
        ) : null}
        {phase11?.alreadyClosed && phase11.journalVerified === false ? (
          <p className="text-sm text-destructive" data-testid="sp-close-missing-journal">
            {t("sp.existingMonthlySplitHas")}
          </p>
        ) : null}

        {closeMutation.error ? (
          <ErrorText className="text-sm text-destructive" role="alert">
            {errorMessage(closeMutation.error)}
          </ErrorText>
        ) : null}
      </div>

      <Dialog
        open={!!reviewedPlan}
        onOpenChange={(open) => {
          if (!open && !closeMutation.isPending) setReviewedPlan(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("sp.splitMonthQuestion", { month: monthLabel(periodMonth) })}</DialogTitle>
            <DialogDescription>{t("sp.confirmMonthlyClose")}</DialogDescription>
          </DialogHeader>
          {reviewedPlan && <MonthlyClosePlan plan={reviewedPlan} />}
          {!reviewCurrent && !closeMutation.isPending && <p role="alert">{t("sp.closeThisDialogAnd")}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewedPlan(undefined)} disabled={closeMutation.isPending}>
              {t("sp.cancel")}
            </Button>
            {recordChanges.allowed && (
              <Button
                onClick={() => closeMutation.mutate()}
                disabled={!reviewCurrent || closeMutation.isPending}
                data-testid="button-sp-confirm-split"
              >
                {closeMutation.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
                {t("sp.confirmSplit")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function MonthlyClosePlan({ plan }: { plan: NonNullable<Phase11Readiness["plan"]> }) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const displayAmount = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div>
        <span className="text-muted-foreground">{t("sp.netProfitLoss")}</span>
        <p className="font-semibold tabular-nums">
          {money(plan.netProfitLossUsd)}
          <span className="block text-xs text-muted-foreground">
            {tNode("sp.display", { displayAmount: displayAmount(Number(plan.netProfitLossUsd)) })}
          </span>
        </p>
      </div>
      <div>
        <span className="text-muted-foreground">{t("sp.freshStartShare")}</span>
        <p className="font-semibold tabular-nums">
          {money(plan.freshStartShareUsd)}
          <span className="block text-xs text-muted-foreground">
            {tNode("sp.display", { displayAmount: displayAmount(Number(plan.freshStartShareUsd)) })}
          </span>
        </p>
      </div>
      <div>
        <span className="text-muted-foreground">{t("sp.hassanShare")}</span>
        <p className="font-semibold tabular-nums">
          {money(plan.hassanShareUsd)}
          <span className="block text-xs text-muted-foreground">
            {tNode("sp.display", { displayAmount: displayAmount(Number(plan.hassanShareUsd)) })}
          </span>
        </p>
      </div>
    </div>
  );
}

function monthlyReview(
  phase11: Phase11Readiness | undefined,
  periodMonth: string,
  companyKey: CompanyKey,
  query: { isFetching: boolean; error: unknown },
  reviewedPlan: Phase11Readiness["plan"] | undefined
) {
  const canOpen =
    phase11?.ready === true &&
    phase11.alreadyClosed !== true &&
    phase11.plan?.periodMonth === periodMonth &&
    !query.isFetching &&
    !query.error &&
    companyKey !== "no-company";
  const reviewCurrent = canOpen && !!reviewedPlan && reviewedPlan === phase11?.plan;
  return { canOpen, reviewCurrent };
}
