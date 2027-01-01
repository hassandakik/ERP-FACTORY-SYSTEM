// Extracted from ./FiscalCloseReview.tsx
import { LabelledInput } from "@/components/ui/labelled-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { ReviewKind } from "./FiscalCloseReviewTypes";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Readiness } from "@/pages/fiscal-close-review/FiscalCloseReviewTypes";
import type { useFiscalCloseReviewState } from "./useFiscalCloseReviewState";
import type { ClientErrorLike } from "@/lib/clientError";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalCloseReviewCatalog } from "@/i18n/catalog/fiscal-close-review";

// Phase 15 never authorizes new GL posting; certification is separate.
const UNIFIED_FINANCIAL_POSTING_CERTIFIED = false;

export function FiscalCloseReviewAuthorizationCard({
  reviewKind,
  setReviewKind,
  note,
  setNote,
  data,
  signoff,
  hasCurrent,
  archiveReason,
  setArchiveReason,
  revoke,
  closeNote,
  setCloseNote,
  confirmText,
  setConfirmText,
  closeMutation,
}: {
  reviewKind: ReviewKind;
  setReviewKind: Dispatch<SetStateAction<ReviewKind>>;
  note: string;
  setNote: Dispatch<SetStateAction<string>>;
  data: Readiness;
  signoff: ReturnType<typeof useFiscalCloseReviewState>["signoff"];
  hasCurrent: {
    id: number;
    kind: ReviewKind;
    reviewerId: string;
    reviewerName: string;
    reviewedAt: string;
    note: string;
    current: boolean;
  }[];
  archiveReason: string;
  setArchiveReason: Dispatch<SetStateAction<string>>;
  revoke: ReturnType<typeof useFiscalCloseReviewState>["revoke"];
  closeNote: string;
  setCloseNote: Dispatch<SetStateAction<string>>;
  confirmText: string;
  setConfirmText: Dispatch<SetStateAction<string>>;
  closeMutation: UseMutationResult<{ closingVoucherId: number }, ClientErrorLike, void, unknown>;
}) {
  const { t } = useModuleTranslation(fiscalCloseReviewCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fiscal-close-review.separateAccountingAndOwner")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">{t("fiscal-close-review.accountingReviewersMustUse")}</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <Label>{t("fiscal-close-review.reviewCapacity")}</Label>
            <Select value={reviewKind} onValueChange={(value) => setReviewKind(value as ReviewKind)}>
              <SelectTrigger className="h-10 w-full" aria-label={t("fiscal-close-review.reviewCapacity")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACCOUNTING">{t("fiscal-close-review.accountingReviewAdminDeveloper")}</SelectItem>
                <SelectItem value="OWNER">{t("fiscal-close-review.ownerApprovalOwner")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <LabelledInput
            wrapperClassName="sm:col-span-2"
            label={t("fiscal-close-review.reviewEvidenceExplanation")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("fiscal-close-review.describeReviewedBalancesAnd")}
          />
        </div>
        <Button
          disabled={
            !data.eligibleForSignoff ||
            note.trim().length < 10 ||
            signoff.isPending ||
            hasCurrent.some((s) => s.kind === reviewKind)
          }
          onClick={() => signoff.mutate()}
        >
          {t("fiscal-close-review.signCurrentSourceFingerprint")}
        </Button>
        {data.signoffs.map((item) => (
          <div key={item.id} className="border-b pb-3 space-y-1">
            <div className="text-sm font-medium">
              {item.kind} · {item.reviewerName} ({item.reviewedAt})
            </div>
            <div className="text-xs text-muted-foreground">
              {item.current
                ? t("fiscal-close-review.validForCurrentSource")
                : t("fiscal-close-review.revokedOrSupersededBy")}
            </div>
            <p className="text-sm">{item.note}</p>
            {item.current && (
              <div className="flex gap-2 flex-wrap items-center">
                <Input
                  className="max-w-xs"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  aria-label={t("fiscal-close-review.reasonToRevokeSigned")}
                  placeholder={t("fiscal-close-review.reasonToRevokeSigned")}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={archiveReason.trim().length < 10 || revoke.isPending}
                  onClick={() => revoke.mutate(item.id)}
                >
                  {t("fiscal-close-review.revokeSignoff")}
                </Button>
              </div>
            )}
          </div>
        ))}
        <div className="border-t pt-4 space-y-3">
          <p className="font-semibold">{t("fiscal-close-review.ownerConfirmedReviewedFiscal")}</p>
          <p className="text-sm text-muted-foreground">{t("fiscal-close-review.thisIsAReal")}</p>
          <LabelledInput
            wrapperClassName=""
            label={t("fiscal-close-review.optionalClosingJournalNote")}
            value={closeNote}
            onChange={(e) => setCloseNote(e.target.value)}
            placeholder={t("fiscal-close-review.financialClosingReference")}
          />
          <LabelledInput
            wrapperClassName=""
            label={t("fiscal-close-review.typeCloseToConfirm", { periodEndDate: data.periodEndDate })}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={"CLOSE " + data.periodEndDate}
          />
          <p className="text-sm text-destructive">{t("fiscal-close-review.phase15SafetyLock")}</p>
          <Button
            disabled={
              !UNIFIED_FINANCIAL_POSTING_CERTIFIED ||
              !data.reviewedCloseReady ||
              confirmText !== "CLOSE " + data.periodEndDate ||
              closeMutation.isPending
            }
            onClick={() => closeMutation.mutate()}
          >
            {t("fiscal-close-review.reviewedClosingLockedPending")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("fiscal-close-review.thisReviewedPathDoes")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
