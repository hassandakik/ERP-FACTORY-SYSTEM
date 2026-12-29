import { useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { confirmAction, promptText } from "@/components/ConfirmHost";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { INTERCOMPANY_TRADE_PATHS } from "@/lib/api/intercompanyTradePaths";
import { intercompanyCatalog, intercompanyText } from "@/i18n/catalog/intercompany";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatUsd } from "@/lib/moneyDisplay";
import { formatDate } from "@/lib/format/dates";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import { voidAsync } from "@/lib/voidAsync";

const reviewSchema = z.object({
  tradeId: z.number(),
  receiptId: z.number(),
  tradeVersion: z.number(),
  originalPostingDate: z.string(),
  reviewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  accountingMode: z.literal("periodic"),
  partial: z.object({ rows: z.array(z.object({ reference: z.string(), quantity: z.string() })) }),
  plan: z.object({ landedBefore: z.string(), landedAfter: z.string() }),
  amendmentReview: z.object({ inventoryDelta: z.string(), cogsDelta: z.string(), retireCount: z.number() }),
});
type Review = z.infer<typeof reviewSchema>;
async function freshReview(offload: OffloadDetailData) {
  if (offload.linkedTradeId == null || offload.linkedTradeVersion == null) throw Error("Missing receipt identity");
  const res = await apiRequest(
    "GET",
    INTERCOMPANY_TRADE_PATHS.replayPreview(offload.linkedTradeId, -offload.id, offload.linkedTradeVersion)
  );
  const review = reviewSchema.parse(await res.json());
  if (
    review.tradeId !== offload.linkedTradeId ||
    review.receiptId !== -offload.id ||
    review.tradeVersion !== offload.linkedTradeVersion
  )
    throw Error("Receipt identity changed");
  return review;
}
function reviewDetails(offload: OffloadDetailData, review: Review) {
  return [
    { label: intercompanyText("intercompany.container"), value: offload.containerNumber },
    { label: intercompanyText("intercompany.historicalAmendmentDate"), value: formatDate(review.originalPostingDate) },
    {
      label: intercompanyText("intercompany.historicalAmendmentOriginal"),
      value: formatUsd(Number(review.plan.landedBefore)),
    },
    {
      label: intercompanyText("intercompany.historicalAmendmentCorrected"),
      value: formatUsd(Number(review.plan.landedAfter)),
    },
    {
      label: intercompanyText("intercompany.historicalAmendmentRefs"),
      value: review.partial.rows.map((row) => row.reference).join(", "),
    },
    {
      label: intercompanyText("intercompany.historicalAmendmentStockDelta"),
      value: formatUsd(Number(review.amendmentReview.inventoryDelta)),
    },
    {
      label: intercompanyText("intercompany.historicalAmendmentCogsDelta"),
      value: formatUsd(Number(review.amendmentReview.cogsDelta)),
    },
    { label: intercompanyText("intercompany.historicalAmendmentRetired"), value: review.amendmentReview.retireCount },
  ];
}
async function postReviewedAmendment(offload: OffloadDetailData) {
  const review = await freshReview(offload);
  const reason = await promptText({
    title: intercompanyText("intercompany.historicalAmendmentReview"),
    label: intercompanyText("intercompany.historicalAmendmentReason"),
    minLength: 15,
  });
  if (!reason || reason.trim().length < 15 || reason.trim().length > 500) return false;
  const confirmed = await confirmAction({
    title: intercompanyText("intercompany.historicalAmendmentReview"),
    description: intercompanyText("intercompany.historicalAmendmentDescription"),
    confirmText: intercompanyText("intercompany.historicalAmendmentApply"),
    tone: "destructive",
    requirePhrase: offload.containerNumber,
    details: reviewDetails(offload, review),
  });
  if (!confirmed) return false;
  const latest = await freshReview(offload);
  if (latest.reviewFingerprint !== review.reviewFingerprint) throw Error("Reviewed receipt changed");
  await apiRequest("POST", INTERCOMPANY_TRADE_PATHS.replayApply(review.tradeId), {
    receiptId: review.receiptId,
    expectedVersion: review.tradeVersion,
    reviewFingerprint: review.reviewFingerprint,
    reason: reason.trim(),
    confirmed: true,
  });
  return true;
}
export function LinkedHistoricalReceiptAmendment({ offload }: { offload: OffloadDetailData }) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const role = useOptionalCompany()?.selectedCompany?.role;
  const { toast } = useToast();
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const run = async () => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      if (!(await postReviewedAmendment(offload))) return;
      await queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^\/api\/(offloads|containers|daybook|tracking|inventory|stock|stats|vouchers|ledger-accounts|accounts|account-statement|intercompany-container-trading)(\/|$)/.test(
            String(queryKey[0])
          ),
      });
      toast({ title: t("intercompany.historicalAmendmentSaved") });
    } catch {
      toast({ title: t("intercompany.historicalAmendmentRefused"), variant: "destructive" });
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  if (!offload.linkedReceiptHistoricalAmendmentAvailable || !["Owner", "Developer"].includes(role ?? "")) return null;
  return (
    <Button
      variant="outline"
      data-testid="button-review-historical-amendment"
      disabled={pending}
      onClick={voidAsync(run)}
    >
      {t("intercompany.historicalAmendmentReview")}
    </Button>
  );
}
