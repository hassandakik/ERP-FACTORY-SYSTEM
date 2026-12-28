import { LabelledInput } from "@/components/ui/labelled-input";
import type {
  QueryObserverRefetchErrorResult,
  QueryObserverLoadingErrorResult,
  UseQueryResult,
} from "@tanstack/react-query";
import type { Mode, Readiness, Kind, Policy } from "./UnifiedAccountingRolloutTypes";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { UnifiedAccountingRolloutSection, useUnifiedAccountingRolloutState } from "./useUnifiedAccountingRolloutState";
import { UnifiedAccountingRolloutCardSection } from "./UnifiedAccountingRolloutCardSection";
import { ReadinessPending, UnifiedAccountingReadinessCard } from "./UnifiedAccountingReadinessCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  unifiedAccountingRolloutCatalog,
  unifiedAccountingRolloutText,
} from "@/i18n/catalog/unified-accounting-rollout";

import { type Dispatch, type SetStateAction } from "react";

type RolloutState = ReturnType<typeof useUnifiedAccountingRolloutState>;

function PhaseCatalogCard({
  phaseCatalog,
  pageForPhase,
  go,
}: {
  phaseCatalog: NonNullable<RolloutState["d"]>["phaseCatalog"];
  pageForPhase: RolloutState["pageForPhase"];
  go: RolloutState["go"];
}) {
  const { t, tNode } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("unified-accounting-rollout.unifiedAccountingProjectPhases")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("unified-accounting-rollout.everyPhaseHasSource")}</p>
        {phaseCatalog.map((entry) => (
          <div key={entry.phase} className="flex flex-wrap gap-2 items-center justify-between border-b py-2 text-sm">
            <div>
              <span className="font-semibold">{tNode("unified-accounting-rollout.phase", { phase: entry.phase })}</span>{" "}
              · {entry.title}
              <p className="text-xs text-muted-foreground">
                {t("unified-accounting-rollout.sourceCommittedPendingVerifica")}
              </p>
            </div>
            {pageForPhase(entry.phase, entry.erpPath) ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const page = pageForPhase(entry.phase, entry.erpPath);
                  if (page) go(page);
                }}
              >
                {t("unified-accounting-rollout.openPage")}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                {t("unified-accounting-rollout.availableInErpAccounting")}
              </span>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default function UnifiedAccountingRollout() {
  const { t, tNode } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  const {
    addReview,
    changeMode,
    confirmation,
    d,
    evidenceReference,
    go,
    hasReview,
    launchReady,
    pageForPhase,
    policyReason,
    policy,
    readiness,
    refresh,
    reviewKind,
    reviewNotes,
    revoke,
    revokeReason,
    selectedCompany,
    selectedMode,
    selectedPolicy,
    setConfirmation,
    setEvidenceReference,
    setPolicyReason,
    setReviewKind,
    setReviewNotes,
    setRevokeReason,
    setTab,
    tab,
  } = useUnifiedAccountingRolloutState();
  const renderUnifiedAccountingRolloutCardSection = () =>
    tab === "release" &&
    !readiness.isError &&
    d && (
      <TabsContent value="release">
        {policy.isLoading ? (
          <LoadingState title={t("unified-accounting-rollout.loadingReleasePolicy")} />
        ) : policy.isError ? (
          <ReleaseLoadError policy={policy} />
        ) : selectedPolicy ? (
          <UnifiedAccountingRolloutCardSection
            changeMode={changeMode}
            confirmation={confirmation}
            launchReady={launchReady}
            policyReason={policyReason}
            selectedMode={selectedMode}
            selectedPolicy={selectedPolicy}
            setConfirmation={setConfirmation}
            setPolicyReason={setPolicyReason}
          />
        ) : (
          <ErrorState
            title={t("unified-accounting-rollout.releasePolicyUnavailableFor")}
            actionLabel={t("unified-accounting-rollout.retry")}
            onAction={() => void policy.refetch()}
          />
        )}
      </TabsContent>
    );
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as typeof tab)}
      className="p-3 sm:p-5 space-y-5"
      data-testid="unified-accounting-rollout"
    >
      <PageHeader
        title={t("unified-accounting-rollout.unifiedAccountingIntegrationRo")}
        meta={
          <>
            {tNode("unified-accounting-rollout.phase15", {
              name: selectedCompany?.name ?? t("unified-accounting-rollout.selectedCompany"),
            })}
          </>
        }
        subtitle={t("unified-accounting-rollout.companySpecificReadOnly")}
      />
      <Card>
        <CardContent className="pt-5 space-y-3">
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <p className="font-semibold">
              {tNode("unified-accounting-rollout.releaseMode", {
                selectedModeLabel: selectedModeLabel(selectedMode, d),
              })}
            </p>
            <Button variant="outline" disabled={readiness.isFetching} onClick={() => void refresh()}>
              {t("unified-accounting-rollout.refreshReleaseReadiness")}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {d?.pilotOperational
              ? t("unified-accounting-rollout.currentMetadataWriteEligibilit")
              : t("unified-accounting-rollout.newUnifiedAccountingMetadata")}
          </p>
          <p className="text-xs text-muted-foreground break-all">
            {tNode("unified-accounting-rollout.deployedRevision", {
              deployedSha: d?.deployedSha ?? t("unified-accounting-rollout.notAvailableSourceSignoff"),
            })}
          </p>
          <p className="text-xs font-medium text-destructive">
            {t("unified-accounting-rollout.uncertifiedSourceImplementatio")}
          </p>
        </CardContent>
      </Card>
      <TabsList aria-label={t("unified-accounting-rollout.accountingRollout")}>
        {(["readiness", "reviews", "release", "phases"] as const).map((k) => (
          <TabsTrigger key={k} value={k}>
            {
              (
                {
                  readiness: t("unified-accounting-rollout.safetyReadiness"),
                  reviews: t("unified-accounting-rollout.reviewEvidence"),
                  release: t("unified-accounting-rollout.ownerRolloutControls"),
                  phases: t("unified-accounting-rollout.all15Phases"),
                } as const
              )[k]
            }
          </TabsTrigger>
        ))}
      </TabsList>
      {(readiness.isError || !d) && <ReadinessPending tab={tab} readiness={readiness} />}
      {renderReadiness(tab, readiness, d)}
      {tab === "reviews" && !readiness.isError && d && (
        <TabsContent value="reviews">
          <Card>
            <CardHeader>
              <CardTitle>{t("unified-accounting-rollout.manualReleasePinnedCertificati")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {t("unified-accounting-rollout.independentTechnicalAndSecurit")}
              </p>
              <UnifiedAccountingRolloutSection
                evidenceReference={evidenceReference}
                reviewKind={reviewKind}
                reviewNotes={reviewNotes}
                setEvidenceReference={setEvidenceReference}
                setReviewKind={setReviewKind}
                setReviewNotes={setReviewNotes}
              />
              <Button
                disabled={
                  missingRolloutEvidence(d, hasReview, reviewKind, evidenceReference, reviewNotes) ||
                  addReview.isPending
                }
                onClick={() => addReview.mutate()}
              >
                {t("unified-accounting-rollout.recordExternalEvidenceReview")}
              </Button>
              <RevokeReasonField revokeReason={revokeReason} setRevokeReason={setRevokeReason} />
              {d.releaseReviews.length === 0 && (
                <EmptyState title={t("unified-accounting-rollout.noReviewsAreRecorded")} />
              )}
              {d.releaseReviews.map((v) => (
                <div key={v.id} className="border-b py-3 text-sm space-y-1">
                  <p className="font-semibold">
                    {v.kind} · {v.reviewerName} ·{" "}
                    {v.revoked ? t("unified-accounting-rollout.revoked") : t("unified-accounting-rollout.current")}
                  </p>
                  <p>
                    {v.reviewedAt} · {v.evidenceReference}
                  </p>
                  <p className="text-muted-foreground">{v.notes}</p>
                  {!v.revoked && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revokeReason.trim().length < 10 || revoke.isPending}
                      onClick={() => revoke.mutate(v.id)}
                    >
                      {t("unified-accounting-rollout.ownerRevokeReview")}
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      )}
      {renderUnifiedAccountingRolloutCardSection()}
      {tab === "phases" && !readiness.isError && d && (
        <TabsContent value="phases">
          <PhaseCatalogCard phaseCatalog={d.phaseCatalog} pageForPhase={pageForPhase} go={go} />
        </TabsContent>
      )}
    </Tabs>
  );
}
function RevokeReasonField({
  revokeReason,
  setRevokeReason,
}: {
  revokeReason: string;
  setRevokeReason: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <LabelledInput
      wrapperClassName="border-t pt-3"
      label={t("unified-accounting-rollout.ownerReasonToRevoke")}
      value={revokeReason}
      onChange={(e) => setRevokeReason(e.target.value)}
      placeholder={t("unified-accounting-rollout.atLeastTenCharacters")}
    />
  );
}

function ReleaseLoadError({
  policy,
}: {
  policy: QueryObserverRefetchErrorResult<Policy, Error> | QueryObserverLoadingErrorResult<Policy, Error>;
}) {
  const { t } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <ErrorState
      title={t("unified-accounting-rollout.couldNotLoadRelease2")}
      description={policy.error.message}
      actionLabel={t("unified-accounting-rollout.retry")}
      onAction={() => void policy.refetch()}
    />
  );
}

function missingRolloutEvidence(
  d: Readiness,
  hasReview: (kind: Kind) => boolean | undefined,
  reviewKind: Kind,
  evidenceReference: string,
  reviewNotes: string
) {
  return (
    !d.deployedSha || hasReview(reviewKind) || evidenceReference.trim().length < 12 || reviewNotes.trim().length < 10
  );
}

function renderReadiness(
  tab: "readiness" | "reviews" | "release" | "phases",
  readiness: UseQueryResult<Readiness, Error>,
  d: Readiness | undefined
) {
  return (
    tab === "readiness" &&
    !readiness.isError &&
    d && (
      <TabsContent value="readiness">
        <UnifiedAccountingReadinessCard d={d} />
      </TabsContent>
    )
  );
}

function selectedModeLabel(selectedMode: Mode, d: Readiness | undefined) {
  return selectedMode === "READ_ONLY"
    ? unifiedAccountingRolloutText("unified-accounting-rollout.readOnlyNewFinancial")
    : d?.pilotOperational
      ? unifiedAccountingRolloutText("unified-accounting-rollout.metadataOnlyPilotActive")
      : unifiedAccountingRolloutText("unified-accounting-rollout.metadataPilotConfiguredWriters");
}
