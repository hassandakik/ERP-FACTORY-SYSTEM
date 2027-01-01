import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import type { TestOtwReview, TestParentReview } from "./PropertiesTestCutoverPanel";
import { downloadJson } from "@/lib/downloadBlob";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, PoimportMessage, poimportText } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import type { ClientErrorLike } from "@/lib/clientError";

const prefix = "/api/intercompany-container-trading";

type Receipt = {
  id: number;
  payload: { committed: true; groupNetPosition: { before: { netPosition: number }; after: { netPosition: number } } };
};
type Status = {
  enabled: boolean;
  result: Receipt | null;
  expected: { containers: number; landed: string; suppliers: number; excluded: number; protectedPoReferences: number };
};

export function PropertiesProductionCutoverPanel({
  erpCompanyId,
  asOf,
  otw,
  parent,
  ready,
  provisioningEvidence,
}: {
  erpCompanyId: number;
  asOf: string;
  otw: TestOtwReview | null;
  parent: TestParentReview | null;
  ready: boolean;
  provisioningEvidence: string;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const [attempted, setAttempted] = useState(false);
  const [rejectedBaseline, setRejectedBaseline] = useState<string | null>(null);
  const statusUrl =
    prefix + "/production-cutover-status?erpCompanyId=" + erpCompanyId + "&asOf=" + encodeURIComponent(asOf);
  const status = useQuery({
    queryKey: [statusUrl],
    queryFn: async () => (await (await apiRequest("GET", statusUrl)).json()) as Status,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const commit = useSaveAction({
    mutationFn: async ({ body }: { body: Record<string, unknown>; baselineDigest: string }) => {
      const result = (await (
        await apiRequest("POST", prefix + "/production-cutover-commit", body, false, 900000)
      ).json()) as Receipt & { committed?: boolean };
      if (result.committed !== true || result.payload.committed !== true)
        throw new Error(poimportText("poimport.commitNotConfirmedCheck"));
      return result;
    },
    onStart: () => {
      setAttempted(true);
      setRejectedBaseline(null);
    },
    onSaved: () => void status.refetch(),
    // The panel shows the reason with what to do next.
    errorTitle: shownOnScreen,
    onFailed: (error: ClientErrorLike & { status?: number }, { baselineDigest }) => {
      if (error.status === 409 && error.code === "PROPERTIES_CUTOVER_BASELINE_STALE") {
        setRejectedBaseline(baselineDigest);
      }
      void status.refetch();
    },
  });
  const approval = status.data;
  const result = commit.data ?? approval?.result;
  // A typed stale conflict is a known pre-write refusal, not an ambiguous commit.
  // Never allow a repeat with the rejected review or after an unknown outcome.
  const attemptBlocked = isAttemptBlocked(attempted, rejectedBaseline, status, otw, parent);
  const scopeMatches = matchesScope(approval, otw);
  const reviewedPayload = () =>
    ready && otw && parent
      ? {
          erpCompanyId,
          asOf,
          parent: parent.request,
          otw: otw.request,
          expectedOriginalParentDigest: parent.digest,
          expectedOriginalOtwDigest: otw.digest,
          expectedProvisioningDigest: parent.provisioningDigest,
          provisioningEvidence: provisioningEvidence.trim(),
        }
      : null;
  const reviewedBody = reviewedPayload();
  const reviewExport = useSaveAction({
    mutationFn: async (body: NonNullable<typeof reviewedBody>) => {
      const evidence = await (await apiRequest("POST", prefix + "/production-cutover-review-export", body)).json();
      downloadJson(evidence, "properties-production-otw-review.json");
    },
    errorTitle: shownOnScreen,
  });
  const start = () => {
    if (
      attemptBlocked ||
      commit.isPending ||
      status.isFetching ||
      !approval?.enabled ||
      result ||
      !reviewedBody ||
      !otw ||
      !scopeMatches
    )
      return;
    commit.mutate({ body: reviewedBody, baselineDigest: otw.baselineDigest });
  };
  const renderButton = () =>
    approval?.enabled ? (
      <>
        {!ready && <p className="text-sm">{t("poimport.completeTheCurrentFull")}</p>}
        <Button
          type="button"
          variant="destructive"
          disabled={!reviewedBody || !scopeMatches || attemptBlocked || status.isFetching || commit.isPending}
          onClick={start}
        >
          {t("poimport.transferAll122Otw")}
        </Button>
      </>
    ) : (
      <p className="text-sm">{t("poimport.productionTransferIsNot")}</p>
    );
  return (
    <section className="space-y-3 rounded-md border p-4" data-testid="properties-production-cutover">
      <h3 className="font-semibold">{t("poimport.t3bProductionOtwTransfer")}</h3>
      <p className="text-sm">{t("poimport.transferTheReviewedOtw")}</p>
      <Button
        type="button"
        variant="outline"
        disabled={status.isFetching || commit.isPending}
        onClick={() => void status.refetch()}
      >
        {t("poimport.checkPermanentProductionStatus")}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!reviewedBody || reviewExport.isPending || commit.isPending}
        onClick={() => {
          if (reviewedBody) reviewExport.mutate(reviewedBody);
        }}
      >
        {t("poimport.downloadExactProductionReview")}
      </Button>
      {approvalClass(approval)}
      {reviewedBody && approval && !scopeMatches && !result && <p role="alert">{t("poimport.thisReviewDoesNot")}</p>}
      {reviewExport.error && <p role="alert">{reviewExport.error.message}</p>}
      {status.error && <p role="alert">{status.error.message}</p>}
      {renderProgress(status, result)}
      {result ? (
        <p role="status">
          {tNode("poimport.productionTransferCommittedRec", {
            id: result.id,
            netPosition: result.payload.groupNetPosition.after.netPosition,
          })}
        </p>
      ) : (
        renderButton()
      )}
      {commit.error && (
        <p role="alert">
          {rejectedBaseline
            ? t("poimport.transferRefusedBeforePosting")
            : t("poimport.doNotResubmitFrom", { message: String(commit.error.message) })}
        </p>
      )}
    </section>
  );
}
function isAttemptBlocked(
  attempted: boolean,
  rejectedBaseline: string | null,
  status: import("@tanstack/react-query").UseQueryResult<Status, Error>,
  otw: TestOtwReview | null,
  parent: TestParentReview | null
) {
  return (
    attempted &&
    !(
      rejectedBaseline &&
      status.isSuccess &&
      otw &&
      parent &&
      otw.baselineDigest === parent.baselineDigest &&
      otw.baselineDigest !== rejectedBaseline
    )
  );
}

function matchesScope(approval: Status | undefined, otw: TestOtwReview | null) {
  return !!(
    approval &&
    otw &&
    otw.containerIds.length === approval.expected.containers &&
    otw.landedTotal === approval.expected.landed
  );
}

function renderProgress(
  status: import("@tanstack/react-query").UseQueryResult<Status, Error>,
  result: Receipt | null | undefined
) {
  return (
    status.isSuccess &&
    !status.isFetching &&
    !result && (
      <p className="text-sm" role="status">
        <PoimportMessage k="poimport.noCommittedProductionTransfer" />
      </p>
    )
  );
}

function approvalClass(approval: Status | undefined) {
  return (
    approval && (
      <p className="text-sm">
        <PoimportMessage
          k="poimport.expectedProductionScopeContain"
          params={{
            containers: approval.expected.containers,
            landed: approval.expected.landed,
            suppliers: approval.expected.suppliers,
            excluded: approval.expected.excluded,
            protectedPoReferences: approval.expected.protectedPoReferences,
          }}
        />
      </p>
    )
  );
}
