import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import type { TestOtwReview, TestParentReview } from "./PropertiesTestCutoverPanel";

const prefix = "/api/intercompany-container-trading";
const phrase = "TRANSFER APPROVED OTW IN PRODUCTION";

type Receipt = {
  id: number;
  payload: { committed: true; groupNetPosition: { before: { netPosition: number }; after: { netPosition: number } } };
};
type Status = {
  enabled: boolean;
  approvalId: string | null;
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
  const [confirmation, setConfirmation] = useState("");
  const [attempted, setAttempted] = useState(false);
  const statusUrl =
    prefix + "/production-cutover-status?erpCompanyId=" + erpCompanyId + "&asOf=" + encodeURIComponent(asOf);
  const status = useQuery({
    queryKey: [statusUrl],
    queryFn: async () => (await (await apiRequest("GET", statusUrl)).json()) as Status,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const commit = useMutation({
    retry: false,
    mutationFn: async (body: Record<string, unknown>) => {
      const result = (await (
        await apiRequest("POST", prefix + "/production-cutover-commit", body, false, 900000)
      ).json()) as Receipt & { committed?: boolean };
      if (result.committed !== true || result.payload.committed !== true)
        throw new Error("Commit not confirmed. Check permanent status.");
      return result;
    },
    onMutate: () => setAttempted(true),
    onSuccess: () => {
      void status.refetch();
    },
  });
  const approval = status.data;
  const result = commit.data ?? approval?.result;
  const scopeMatches = !!(
    approval && otw &&
    otw.containerIds.length === approval.expected.containers &&
    otw.landedTotal === approval.expected.landed
  );
  const reviewedBody =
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
  const reviewExport = useMutation({
    retry: false,
    mutationFn: async (body: NonNullable<typeof reviewedBody>) => {
      const evidence = await (await apiRequest("POST", prefix + "/production-cutover-review-export", body)).json();
      const file = URL.createObjectURL(new Blob([JSON.stringify(evidence, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = file;
      link.download = "properties-production-otw-review.json";
      link.click();
      URL.revokeObjectURL(file);
    },
  });
  const start = () => {
    if (
      attempted ||
      commit.isPending ||
      status.isFetching ||
      !approval?.enabled ||
      result ||
      !reviewedBody ||
      !scopeMatches ||
      confirmation !== phrase
    )
      return;
    commit.mutate({ ...reviewedBody, confirmation, approvalId: approval.approvalId });
  };
  return (
    <section className="space-y-3 rounded-md border p-4" data-testid="properties-production-cutover">
      <h3 className="font-semibold">3B. Production OTW transfer</h3>
      <p className="text-sm">
        Separate from the isolated test transfer. Production stays locked until an independently verified backup and
        fresh accounting approval for the exact reviewed scope are on file.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={status.isFetching || commit.isPending}
        onClick={() => void status.refetch()}
      >
        Check permanent production status
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!reviewedBody || reviewExport.isPending || commit.isPending}
        onClick={() => {
          if (reviewedBody) reviewExport.mutate(reviewedBody);
        }}
      >
        Download exact production review request
      </Button>
      {approval && (
        <p className="text-sm">
          Expected production scope: {approval.expected.containers} containers · USD {approval.expected.landed} ·{" "}
          {approval.expected.suppliers} suppliers · {approval.expected.excluded} exclusions ·{" "}
          {approval.expected.protectedPoReferences} protected historical PO references.
        </p>
      )}
      {reviewedBody && approval && !scopeMatches && !result && (
        <p role="alert">This review does not match the production scope. Refresh the full-group review before proceeding.</p>
      )}
      {reviewExport.error && <p role="alert">{reviewExport.error.message}</p>}
      {status.error && <p role="alert">{status.error.message}</p>}
      {result ? (
        <p role="status">
          Production transfer committed, receipt #{result.id}. Group Net Position:{" "}
          {result.payload.groupNetPosition.after.netPosition}.
        </p>
      ) : approval?.enabled ? (
        <>
          {!ready && <p className="text-sm">Complete the current full-group review before proceeding.</p>}
          <label className="block text-sm">
            Type {phrase}
            <input
              className="block w-full rounded border bg-background p-2"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              disabled={attempted}
              autoComplete="off"
            />
          </label>
          <Button
            type="button"
            variant="destructive"
            disabled={!reviewedBody || !scopeMatches || confirmation !== phrase || attempted || status.isFetching || commit.isPending}
            onClick={start}
          >
            Commit approved production OTW transfer
          </Button>
        </>
      ) : (
        <p className="text-sm">No production approval is active. This is the live transfer option; the test transfer cannot unlock it.</p>
      )}
      {commit.error && (
        <p role="alert">
          {commit.error.message} Do not resubmit from this screen. Check permanent production status first.
        </p>
      )}
    </section>
  );
}
