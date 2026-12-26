// Extracted from ./FiscalCloseReview.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FiscalCloseReviewCardSectionContent, useFiscalCloseReviewState } from "./FiscalCloseReviewCardSectionContent";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalCloseReviewCatalog } from "@/i18n/catalog/fiscal-close-review";
export { useFiscalCloseReviewState } from "./FiscalCloseReviewCardSectionContent";

export function FiscalCloseReviewCardSection({
  accounts,
  canQuery,
  data,
  end,
  readiness,
  retainedId,
  setConfirmText,
  setEnd,
  setRetainedId,
  setStart,
  start,
}: Pick<
  ReturnType<typeof useFiscalCloseReviewState>,
  | "accounts"
  | "canQuery"
  | "data"
  | "end"
  | "readiness"
  | "retainedId"
  | "setConfirmText"
  | "setEnd"
  | "setRetainedId"
  | "setStart"
  | "start"
>) {
  const { t, tNode } = useModuleTranslation(fiscalCloseReviewCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fiscal-close-review.periodAndRetainedEarnings")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <FiscalCloseReviewCardSectionContent
          accounts={accounts}
          end={end}
          retainedId={retainedId}
          setConfirmText={setConfirmText}
          setEnd={setEnd}
          setRetainedId={setRetainedId}
          setStart={setStart}
          start={start}
        />
        {data?.history.latestClosedEnd && (
          <p className="text-sm text-muted-foreground">
            {tNode("fiscal-close-review.latestClosedPeriodEnds", {
              latestClosedEnd: data.history.latestClosedEnd,
              expectedNextStart: data.history.expectedNextStart,
            })}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{t("fiscal-close-review.onlyAnExistingActive")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={!canQuery || readiness.isFetching}
            onClick={voidAsync(() => readiness.refetch())}
          >
            {t("fiscal-close-review.refreshFinancialEvidence")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("fiscal-close-review.everyRefreshRecalculatesThe")}</span>
        </div>
      </CardContent>
    </Card>
  );
}
