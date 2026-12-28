import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedAccountingRolloutCatalog } from "@/i18n/catalog/unified-accounting-rollout";
import type { Readiness } from "./UnifiedAccountingRolloutTypes";

export function ReleaseReviewRow({
  v,
  canRevoke,
  onRevoke,
}: {
  v: Readiness["releaseReviews"][number];
  canRevoke: boolean;
  onRevoke: () => void;
}) {
  const { t } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <div className="border-b py-3 text-sm space-y-1">
      <p className="font-semibold">
        {v.kind} · {v.reviewerName} ·{" "}
        {v.revoked ? t("unified-accounting-rollout.revoked") : t("unified-accounting-rollout.current")}
      </p>
      <p>
        {v.reviewedAt} · {v.evidenceReference}
      </p>
      <p className="text-muted-foreground">{v.notes}</p>
      {!v.revoked && (
        <Button variant="outline" size="sm" disabled={!canRevoke} onClick={onRevoke}>
          {t("unified-accounting-rollout.ownerRevokeReview")}
        </Button>
      )}
    </div>
  );
}
