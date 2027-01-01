import { codeLabel } from "@/components/CodeLabel";
import { useSackReviewApproval } from "./useSackReviewGuard";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { getJson } from "./retailInventoryTypes";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
type Review = {
  identity: { dispatchId: number; revision: number };
  totalBales: number;
  factoryReceivable: string;
  retailPayable: string;
  factoryDate: string;
  factoryStatus: string;
  records: { baleId: number; receiptId: number | null; status: string | null; voucherId: number | null }[];
  blockers: string[];
  reviewFingerprint: string;
};
export function RetailSackTripCorrection({
  companyId,
  sackId,
  disabled,
}: {
  companyId: number;
  sackId: number;
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const { open, setOpen, active, q, apply, reviewIsCurrent, locked } = useTripCorrection(companyId, sackId, disabled);
  if (!active) return null;
  const review = q.data;
  return (
    <div className="space-y-2">
      <Button variant="outline" size="sm" disabled={locked} onClick={() => setOpen((v) => !v)}>
        {open ? t("retail.hideReversalReview") : t("retail.reviewFactoryTripReversal")}
      </Button>
      {open && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          {q.isFetching ? (
            <p>{t("retail.retailSackTripCorrection.checkingReceiptsPaymentsAndStock")}</p>
          ) : q.isError ? (
            <p role="alert">{q.error.message}</p>
          ) : (
            review && (
              <>
                <TripReviewDetails review={review} />
                <Button
                  variant="destructive"
                  disabled={locked || review.blockers.length > 0}
                  onClick={voidAsync(() => confirmReversal(review, reviewIsCurrent, apply.mutate))}
                >
                  {t("retail.retailSackTripCorrection.reverseWholeDispatch")}
                </Button>
              </>
            )
          )}
          {apply.isError && <p role="alert">{apply.error.message}</p>}
        </div>
      )}
    </div>
  );
}

/** A reversed trip changes the sacks, the stock and both companies' books. */
const TRIP_LISTS = [
  "retail-sack-intakes",
  "retail-sack-intake-detail",
  "retail-sack-reservations",
  "retail-sack-factory-reconciliation",
  "retail-inventory-reconciliation",
  "retail-sack-location-inventory",
  "retail-products",
  "retail-pos-items",
  API.suppliers.list.path,
  API.customers.list.path,
  API.daybook.root.path,
  API.vouchers.root.path,
].map((key) => [key]);

function useTripCorrection(companyId: number, sackId: number, disabled: boolean) {
  const { t } = useModuleTranslation(retailCatalog);
  const [open, setOpen] = useState(false),
    [key] = useState(() => crypto.randomUUID());
  const active = useSackOperatorAccess(companyId).financialApproval;
  const path = `/api/retail/sack-intake/${sackId}/factory-correction`;
  const q = useQuery<Review>({
    queryKey: ["retail-sack-trip-correction", companyId, sackId],
    queryFn: () => getJson(path),
    enabled: active && open && !disabled,
    staleTime: 0,
    retry: false,
  });
  const reviewIsCurrent = useSackReviewApproval(
    companyId,
    active && open && !q.isError,
    q.data?.reviewFingerprint,
    disabled || q.isFetching
  );
  const apply = useSaveAction({
    mutationFn: async ({ reviewFingerprint, reason }: { reviewFingerprint: string; reason: string }) => {
      if (!active) throw Error(t("retail.reopenThisSackIn"));
      return (
        await apiRequest("POST", path, {
          requestKey: key,
          reviewFingerprint,
          reason,
          confirmAllReceipts: true,
          confirmFactoryReversal: true,
        })
      ).json();
    },
    onAccepted: () => setOpen(false),
    invalidate: TRIP_LISTS,
    waitForRefresh: true,
    errorTitle: shownOnScreen,
    onFailed: () => void q.refetch(),
  });

  return { open, setOpen, active, q, apply, reviewIsCurrent, locked: disabled || apply.isPending };
}

function TripReviewDetails({ review }: { review: Review }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <>
      <p>
        {tNode("retail.retailSackTripCorrection.dispatchBalesFactoryReceivableUsdRetail", {
          dispatchId: review.identity.dispatchId,
          totalBales: review.totalBales,
          factoryReceivable: review.factoryReceivable,
          retailPayable: review.retailPayable,
        })}
      </p>
      {review.factoryStatus === "CONSOLIDATED" && <p>{t("retail.retailSackTripCorrection.thisTruckIsOnACombined")}</p>}
      <ul>
        {review.records.map((r) => (
          <li key={r.baleId}>
            {tNode("retail.retailSackTripCorrection.bale", {
              baleId: r.baleId,
              replaceAll: codeLabel(r.status ?? "reserved"),
            })}
            {r.receiptId ? ` ${t("retail.receipt", { receiptId: r.receiptId })}` : ""}
            {r.voucherId ? ` ${t("retail.voucher3", { voucherId: r.voucherId })}` : ""}
          </li>
        ))}
      </ul>
      {review.blockers.map((reason) => (
        <p key={reason} role="alert">
          {reason}
        </p>
      ))}
    </>
  );
}

async function confirmReversal(
  review: Review,
  reviewIsCurrent: () => Promise<boolean>,
  apply: (request: { reviewFingerprint: string; reason: string }) => void
) {
  if (
    (await reviewIsCurrent()) &&
    (await confirmAction({
      title: retailText("retail.reverseFactoryDispatchAnd", { dispatchId: review.identity.dispatchId }),
      description: retailText(
        review.factoryStatus === "CONSOLIDATED" ? "retail.removeAllOnHandCredit" : "retail.removeAllOnHandReverse",
        { retailPayable: review.retailPayable, factoryReceivable: review.factoryReceivable }
      ),
      confirmText: retailText("retail.reverseWholeDispatch"),
      details: [
        { label: retailText("retail.bales"), value: review.totalBales },
        { label: retailText("retail.factoryDate"), value: review.factoryDate },
      ],
      tone: "destructive",
    })) &&
    (await reviewIsCurrent())
  )
    apply({
      reviewFingerprint: review.reviewFingerprint,
      reason: `Reverse Factory dispatch #${review.identity.dispatchId} and linked Retail receipts`,
    });
}
