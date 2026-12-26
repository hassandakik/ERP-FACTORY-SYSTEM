// Extracted from ./UnifiedAccountingRollout.tsx to keep that module under the source-size cap.
import { LabelledInput } from "@/components/ui/labelled-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useUnifiedAccountingRolloutState } from "./useUnifiedAccountingRolloutState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedAccountingRolloutCatalog } from "@/i18n/catalog/unified-accounting-rollout";

export function UnifiedAccountingRolloutCardSection({
  changeMode,
  confirmation,
  launchReady,
  policyReason,
  selectedMode,
  selectedPolicy,
  setConfirmation,
  setPolicyReason,
}: Pick<
  ReturnType<typeof useUnifiedAccountingRolloutState>,
  | "changeMode"
  | "confirmation"
  | "launchReady"
  | "policyReason"
  | "selectedMode"
  | "selectedPolicy"
  | "setConfirmation"
  | "setPolicyReason"
>) {
  const { t, tNode } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("unified-accounting-rollout.ownerGovernedCompanyRollout")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">{t("unified-accounting-rollout.aMetadataPilotWould")}</p>
        <p className="text-sm text-muted-foreground">
          {tNode("unified-accounting-rollout.approvedSourceRevisionLast", {
            releaseSha: selectedPolicy?.releaseSha ?? t("unified-accounting-rollout.none"),
            updatedAt: selectedPolicy?.updatedAt ?? t("unified-accounting-rollout.notConfigured"),
          })}
        </p>
        <LabelledInput
          wrapperClassName=""
          label={t("unified-accounting-rollout.ownerSRolloutDecision")}
          value={policyReason}
          onChange={(e) => setPolicyReason(e.target.value)}
          placeholder={t("unified-accounting-rollout.whyThisCompanyShould")}
        />
        <LabelledInput
          wrapperClassName=""
          label={t("unified-accounting-rollout.typeApprovePilotOr")}
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          placeholder={t("unified-accounting-rollout.exactConfirmationPhrase")}
        />
        <div className="flex gap-2 flex-wrap">
          <Button
            disabled={
              !launchReady ||
              selectedMode === "METADATA_PILOT" ||
              confirmation !== "APPROVE PILOT" ||
              policyReason.trim().length < 10 ||
              changeMode.isPending
            }
            onClick={() => changeMode.mutate("METADATA_PILOT")}
          >
            {t("unified-accounting-rollout.ownerApproveMetadataOnly")}
          </Button>
          <Button
            variant="outline"
            disabled={
              selectedMode === "READ_ONLY" ||
              confirmation !== "RETURN READ ONLY" ||
              policyReason.trim().length < 10 ||
              changeMode.isPending
            }
            onClick={() => changeMode.mutate("READ_ONLY")}
          >
            {t("unified-accounting-rollout.ownerReturnToRead")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("unified-accounting-rollout.phase15DeliberatelyKeeps")}</p>
        <p className="text-xs text-muted-foreground">{t("unified-accounting-rollout.ifTheDeployedSource")}</p>
      </CardContent>
    </Card>
  );
}
