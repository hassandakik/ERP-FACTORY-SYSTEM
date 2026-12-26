// Extracted from ./FiscalCloseReview.tsx to keep that module under the source-size cap.
import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFiscalCloseReviewState } from "./useFiscalCloseReviewState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalCloseReviewCatalog } from "@/i18n/catalog/fiscal-close-review";

export function FiscalCloseReviewEnforcementCard({
  changePolicy,
  policy,
  policyConfirm,
  policyReason,
  setPolicyConfirm,
  setPolicyReason,
}: Pick<
  ReturnType<typeof useFiscalCloseReviewState>,
  "changePolicy" | "policy" | "policyConfirm" | "policyReason" | "setPolicyConfirm" | "setPolicyReason"
>) {
  const { t, tNode } = useModuleTranslation(fiscalCloseReviewCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fiscal-close-review.reviewedCloseEnforcementOwner")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {policy.isError && (
          <ErrorText className="text-destructive text-sm">{(policy.error as Error).message}</ErrorText>
        )}
        {policy.data && (
          <>
            <p className="font-medium text-sm">
              {policy.data.enforceReviewedClose
                ? t("fiscal-close-review.requiredEveryNewClose")
                : t("fiscal-close-review.compatibilityModeTheOriginal")}
            </p>
            <p className="text-xs text-muted-foreground">{t("fiscal-close-review.defaultsToCompatibilityMode")}</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="review-policy-reason">{t("fiscal-close-review.ownerReasonForPolicy")}</Label>
                <Input
                  id="review-policy-reason"
                  value={policyReason}
                  onChange={(e) => setPolicyReason(e.target.value)}
                  placeholder={t("fiscal-close-review.explainWhyTheFiscal")}
                />
              </div>
              <div>
                <Label htmlFor="review-policy-confirm">{t("fiscal-close-review.typePolicyChangeTo")}</Label>
                <Input
                  id="review-policy-confirm"
                  value={policyConfirm}
                  onChange={(e) => setPolicyConfirm(e.target.value)}
                  placeholder={t("fiscal-close-review.policyChange")}
                />
              </div>
            </div>
            <Button
              variant="outline"
              className="h-auto min-h-9 max-w-full whitespace-normal text-start"
              disabled={policyReason.trim().length < 10 || policyConfirm !== "POLICY CHANGE" || changePolicy.isPending}
              onClick={() => {
                if (policy.data) changePolicy.mutate(!policy.data.enforceReviewedClose);
              }}
            >
              {policy.data.enforceReviewedClose
                ? t("fiscal-close-review.disableMandatoryReviewedClose")
                : t("fiscal-close-review.requireIndependentReviewedClos")}
            </Button>
            {policy.data.updatedAt && (
              <p className="text-xs text-muted-foreground">
                {tNode("fiscal-close-review.lastChange", {
                  updatedAt: policy.data.updatedAt,
                  reason: policy.data.reason,
                })}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function FiscalCloseReviewRecordedClosesCard({
  history,
}: Pick<ReturnType<typeof useFiscalCloseReviewState>, "history">) {
  const { t, tNode } = useModuleTranslation(fiscalCloseReviewCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fiscal-close-review.recordedReviewedFiscalCloses")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {history.isError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {(history.error as Error).message}
          </ErrorText>
        )}
        <div className="max-h-[540px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-start">
                <th className="p-2">{t("fiscal-close-review.recorded")}</th>
                <th className="p-2">{t("fiscal-close-review.closureVoucher")}</th>
                <th className="p-2">{t("fiscal-close-review.accountingReviewer")}</th>
                <th className="p-2">{t("fiscal-close-review.ownerReviewer")}</th>
                <th className="p-2">{t("fiscal-close-review.status")}</th>
              </tr>
            </thead>
            <tbody>
              {history.data?.reviewedClosures.map((item) => (
                <tr key={item.id} className="border-b">
                  <td className="p-2">{item.certified_at}</td>
                  <td className="p-2">
                    {tNode("fiscal-close-review.closure2", {
                      fiscal_closure_id: item.fiscal_closure_id ?? t("fiscal-close-review.reopened"),
                    })}
                    <div className="text-xs">
                      {tNode("fiscal-close-review.voucher2", { closing_voucher_id: item.closing_voucher_id })}
                    </div>
                  </td>
                  <td className="p-2">{item.accounting_reviewer}</td>
                  <td className="p-2">{item.owner_reviewer}</td>
                  <td className="p-2">
                    {item.currently_closed
                      ? t("fiscal-close-review.closed")
                      : t("fiscal-close-review.reopenedNoLongerActive")}
                  </td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      </CardContent>
    </Card>
  );
}
