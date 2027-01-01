import { LabelledInput } from "@/components/ui/labelled-input";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
// Extracted from ./UnifiedAccountingRollout.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/queryClient";
import { kinds, read, root, type Kind, type Mode, type Policy, type Readiness } from "./UnifiedAccountingRolloutTypes";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  unifiedAccountingRolloutCatalog,
  type UnifiedAccountingRolloutMessageKey,
} from "@/i18n/catalog/unified-accounting-rollout";
import { refreshListsAndWait } from "@/lib/refreshGroups";
import { doneToast } from "@/lib/errorToast";

export function useUnifiedAccountingRolloutState() {
  const { t } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  const [path, go] = useLocation();
  const prefix = path.startsWith("/factory/") ? "/factory" : path.startsWith("/properties/") ? "/properties" : "";
  const { selectedCompany } = useCompany(),
    companyId = selectedCompany?.id;
  const [tab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: ["readiness", "reviews", "release", "phases"] as const,
    defaultValue: "readiness",
  });
  const [reviewKind, setReviewKind] = useState<Kind>("TECHNICAL");
  const [evidenceReference, setEvidenceReference] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [policyReason, setPolicyReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const readiness = useQuery<Readiness>({
    queryKey: [root + "/readiness", companyId],
    queryFn: () => read(root + "/readiness"),
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const policy = useQuery<Policy>({
    queryKey: [root + "/policy", companyId],
    queryFn: () => read(root + "/policy"),
    enabled: !!companyId,
    retry: false,
  });
  const done = (...[title, description]: UnifiedAccountingRolloutMessageKey[]) => doneToast(t(title), t(description));
  const releaseAction = {
    invalidate: [[root + "/readiness"], [root + "/policy"]],
    waitForRefresh: true,
    errorTitle: t("unified-accounting-rollout.releaseActionRefused"),
  };
  const refresh = () => refreshListsAndWait(releaseAction.invalidate);
  const addReview = useSaveAction({
    mutationFn: async () => {
      if (!readiness.data?.deployedSha) throw new Error(t("unified-accounting-rollout.noDeployedShaFull"));
      const response = await apiRequest("POST", root + "/reviews", {
        kind: reviewKind,
        releaseSha: readiness.data.deployedSha,
        evidenceReference,
        notes: reviewNotes,
      });
      return response.json();
    },
    ...releaseAction,
    success: () =>
      done(
        "unified-accounting-rollout.externalEvidenceRecordSaved",
        "unified-accounting-rollout.thisRecordsHumanReview"
      ),
    onSaved: () => {
      setEvidenceReference("");
      setReviewNotes("");
    },
  });
  const revoke = useSaveAction({
    mutationFn: async (id: number) => {
      return (await apiRequest("POST", root + "/reviews/" + id + "/revoke", { reason: revokeReason })).json();
    },
    ...releaseAction,
    success: t("unified-accounting-rollout.releaseReviewRevokedPilot"),
    onSaved: () => setRevokeReason(""),
  });
  const changeMode = useSaveAction({
    mutationFn: async (mode: Mode) => {
      const response = await apiRequest("POST", root + "/mode", {
        mode,
        releaseSha: mode === "METADATA_PILOT" ? (readiness.data?.deployedSha ?? null) : null,
        reason: policyReason,
      });
      return response.json();
    },
    ...releaseAction,
    success: () =>
      done(
        "unified-accounting-rollout.accountingReleasePolicyUpdated",
        "unified-accounting-rollout.noVoucherPostingsCurrency"
      ),
    onSaved: () => {
      setPolicyReason("");
      setConfirmation("");
    },
  });
  // Do not display or authorize controls from an in-flight response for a
  // previously selected company, even if a cache/browser boundary regresses.
  const d = readiness.data?.companyId === Number(companyId) ? readiness.data : undefined;
  const selectedPolicy = policy.data?.companyId === Number(companyId) ? policy.data : undefined;
  const selectedMode = selectedPolicy?.releaseMode ?? "READ_ONLY";
  const hasReview = (kind: Kind) => d?.releaseReviews.some((x) => x.kind === kind && !x.revoked);
  const pageForPhase = (phase: number, erpPath: string): string | null => {
    if (prefix === "/factory") {
      if (phase === 2) return "/factory/vouchers";
      if (phase === 6) return null; // ERP stock audit has no Factory route
      if (phase === 7) return "/factory/accounting/production";
      return "/factory" + erpPath;
    }
    if (prefix === "/properties") {
      if (phase === 2) return "/properties/vouchers";
      if (phase === 6 || phase === 7 || phase === 12) return null; // no native Property-mode stock/cost-center page
      return "/properties" + erpPath;
    }
    return erpPath;
  };
  const launchReady =
    !!d?.eligibleForExternalReview && !!d.reviewsComplete && !!d.deployedSha && d.metadataEntryReferencesCompatible;
  return {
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
  };
}

export function UnifiedAccountingRolloutSection({
  evidenceReference,
  reviewKind,
  reviewNotes,
  setEvidenceReference,
  setReviewKind,
  setReviewNotes,
}: Pick<
  ReturnType<typeof useUnifiedAccountingRolloutState>,
  "evidenceReference" | "reviewKind" | "reviewNotes" | "setEvidenceReference" | "setReviewKind" | "setReviewNotes"
>) {
  const { t } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <div className="grid sm:grid-cols-3 gap-3">
      <div>
        <Label>{t("unified-accounting-rollout.reviewCapacity")}</Label>
        <Select value={reviewKind} onValueChange={(value) => setReviewKind(value as Kind)}>
          <SelectTrigger className="h-10 w-full" aria-label={t("unified-accounting-rollout.reviewCapacity")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kinds.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <LabelledInput
        wrapperClassName="sm:col-span-2"
        label={t("unified-accounting-rollout.evidenceReferenceCiRun")}
        value={evidenceReference}
        onChange={(e) => setEvidenceReference(e.target.value)}
        placeholder={t("unified-accounting-rollout.linkOrFullTraceable")}
      />
      <LabelledInput
        wrapperClassName="sm:col-span-3"
        label={t("unified-accounting-rollout.whatWasIndependentlyReviewed")}
        value={reviewNotes}
        onChange={(e) => setReviewNotes(e.target.value)}
        placeholder={t("unified-accounting-rollout.summarizeActualChecksAnd")}
      />
    </div>
  );
}
