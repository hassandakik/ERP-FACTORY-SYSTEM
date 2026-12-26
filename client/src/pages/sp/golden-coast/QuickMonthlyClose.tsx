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
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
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
import { spCatalog } from "@/i18n/catalog/sp";

function monthLabel(periodMonth: string): string {
  const [year, month] = periodMonth.split("-").map(Number);
  if (!year || !month) return periodMonth;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Which date to choose. */
function CloseDateHint() {
  return (
    <p className="text-sm text-muted-foreground" data-testid="sp-quick-close-date-hint">
      {releaseDebtEnglish("Choose a valid From and To date to enable the monthly split.")}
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
      if (!reviewCurrent) throw new Error("Review the current monthly split before posting.");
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
        title: releaseDebtEnglish("Monthly close finalized"),
        description: releaseDebtEnglish(
          `The ${periodMonth} split was posted as journal voucher ${result.voucher?.voucherNumber ?? result.voucher?.id ?? "in the ledger"}.`
        ),
      });
    },
    onError: (error: ClientErrorLike) => {
      toast({
        title: releaseDebtEnglish("Monthly close failed"),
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
            <p className="text-sm font-medium">
              {releaseDebtEnglish("Split selected month")}: {monthLabel(periodMonth)}
            </p>
            <p className="text-xs text-muted-foreground">
              {releaseDebtEnglish("The split uses posted ledger activity for the selected month.")}
            </p>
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
              {releaseDebtEnglish("Split")}
            </Button>
          )}
        </div>

        <ReadinessState
          loading={readinessQuery.isLoading}
          error={readinessQuery.error}
          ready={phase11?.ready === true}
          readyText={releaseDebtEnglish("This month is ready for the ledger-derived split.")}
          blockedText={releaseDebtEnglish(
            phase11?.alreadyClosed
              ? "This month has already been split."
              : "This month is not ready to split. Review the server response before continuing."
          )}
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
            <DialogTitle>
              {releaseDebtEnglish("Split")} {monthLabel(periodMonth)}?
            </DialogTitle>
            <DialogDescription>
              {releaseDebtEnglish("Confirm the 50/50 monthly close based on the posted ledger amounts below.")}
            </DialogDescription>
          </DialogHeader>
          {reviewedPlan && <MonthlyClosePlan plan={reviewedPlan} />}
          {!reviewCurrent && !closeMutation.isPending && <p role="alert">{t("sp.closeThisDialogAnd")}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewedPlan(undefined)} disabled={closeMutation.isPending}>
              {releaseDebtEnglish("Cancel")}
            </Button>
            {recordChanges.allowed && (
              <Button
                onClick={() => closeMutation.mutate()}
                disabled={!reviewCurrent || closeMutation.isPending}
                data-testid="button-sp-confirm-split"
              >
                {closeMutation.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
                {releaseDebtEnglish("Confirm split")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function MonthlyClosePlan({ plan }: { plan: NonNullable<Phase11Readiness["plan"]> }) {
  const { tNode } = useModuleTranslation(spCatalog);
  const displayAmount = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div>
        <span className="text-muted-foreground">{releaseDebtEnglish("Net profit / loss")}</span>
        <p className="font-semibold tabular-nums">
          {money(plan.netProfitLossUsd)}
          <span className="block text-xs text-muted-foreground">
            {tNode("sp.display", { displayAmount: displayAmount(Number(plan.netProfitLossUsd)) })}
          </span>
        </p>
      </div>
      <div>
        <span className="text-muted-foreground">{releaseDebtEnglish("Fresh Start share")}</span>
        <p className="font-semibold tabular-nums">
          {money(plan.freshStartShareUsd)}
          <span className="block text-xs text-muted-foreground">
            {tNode("sp.display", { displayAmount: displayAmount(Number(plan.freshStartShareUsd)) })}
          </span>
        </p>
      </div>
      <div>
        <span className="text-muted-foreground">{releaseDebtEnglish("Hassan share")}</span>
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
