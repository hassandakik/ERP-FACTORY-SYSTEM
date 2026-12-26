import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { PropertiesProductionCutoverPanel } from "./PropertiesProductionCutoverPanel";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { downloadJson } from "@/lib/downloadBlob";
import {
  buildTestCutoverCommitBody,
  canCommitTestCutover,
  commitTestCutover,
  isTestCutoverReady,
  testCutoverBlockers,
  type TestOtwReview,
  type TestParentReview,
  type TestStatus,
} from "./propertiesTestCutoverRules";
import {
  TestCutoverApprovalForm,
  TestCutoverBlockerList,
  TestCutoverCommittedResult,
  TestCutoverStatusNotes,
} from "./PropertiesTestCutoverSections";

export type { TestOtwReview, TestParentReview } from "./propertiesTestCutoverRules";

/** Use the exact original reviewed cents, not the partial ready/held plan total. */
export function reviewedTestLandedTotal(costs: readonly string[]): string {
  const cents = costs.reduce((sum, value) => {
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error("Invalid reviewed landed cost");
    const [whole, fraction = ""] = value.split(".");
    return sum + BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  }, BigInt(0));
  return String(cents / BigInt(100)) + "." + String(cents % BigInt(100)).padStart(2, "0");
}

type PanelProps = {
  erpCompanyId: number;
  asOf: string;
  baselineDigest?: string;
  otw: TestOtwReview | null;
  parent: TestParentReview | null;
  phase2Frozen: boolean;
  mappingVerified: boolean;
  compactMode?: boolean;
};

function useTestCutoverStatus(erpCompanyId: number, asOf: string) {
  const [needsStatusCheck, setNeedsStatusCheck] = useState(false);
  const statusUrl = API + "/test-cutover-status?erpCompanyId=" + erpCompanyId + "&asOf=" + encodeURIComponent(asOf);
  const status = useQuery({
    queryKey: [statusUrl],
    queryFn: async () => (await (await apiRequest("GET", statusUrl)).json()) as TestStatus,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const commit = useMutation({
    retry: false,
    mutationFn: commitTestCutover,
    onMutate: () => setNeedsStatusCheck(true),
    onSuccess: () => {
      void status.refetch();
    },
  });
  const check = async () => {
    const refreshed = await status.refetch();
    if (refreshed.isSuccess) setNeedsStatusCheck(false);
  };
  return { status, commit, needsStatusCheck, check };
}

function useTestCutoverApproval(props: PanelProps) {
  const [backupReference, setBackupReference] = useState("");
  const [provisioningEvidence, setProvisioningEvidence] = useState(
    props.compactMode
      ? "Approve the displayed dedicated zero-opening Properties trading and parent-credit account setup. Existing account balances and history remain unchanged."
      : ""
  );
  const [confirmation, setConfirmation] = useState("");
  const [reviewedKey, setReviewedKey] = useState("");
  const { otw, parent, baselineDigest } = props;
  const ready = isTestCutoverReady(props);
  const reviewKey =
    ready && otw && parent
      ? baselineDigest + ":" + otw.digest + ":" + parent.digest + ":" + parent.provisioningDigest
      : "";
  const reviewed = !!reviewKey && reviewedKey === reviewKey;
  return {
    ready,
    reviewed,
    values: { backupReference, provisioningEvidence, confirmation },
    fields: {
      backupReference: { value: backupReference, onChange: setBackupReference },
      provisioningEvidence: { value: provisioningEvidence, onChange: setProvisioningEvidence },
      confirmation: { value: confirmation, onChange: setConfirmation },
    },
    onReviewedChange: (checked: boolean) => setReviewedKey(checked ? reviewKey : ""),
  };
}

export function PropertiesTestCutoverPanel(props: PanelProps) {
  const { status, commit, needsStatusCheck, check } = useTestCutoverStatus(props.erpCompanyId, props.asOf);
  const approval = useTestCutoverApproval(props);
  const { otw, parent } = props;
  const { ready, reviewed, values } = approval;
  const canCommit = canCommitTestCutover({
    status: status.data,
    statusFetching: status.isFetching,
    ready,
    reviewed,
    needsStatusCheck,
    ...values,
  });
  const start = () => {
    if (!canCommit || commit.isPending || !otw || !parent) return;
    // Capture the exact approval at the click; do not read changed state from
    // an asynchronous mutation callback or from another company.
    commit.mutate(
      buildTestCutoverCommitBody({ erpCompanyId: props.erpCompanyId, asOf: props.asOf, otw, parent, ...values })
    );
  };
  const result = commit.data ?? status.data?.result;
  const download = () => {
    if (!result) return;
    downloadJson(result, "properties-test-cutover-result-" + result.id + ".json");
  };
  return (
    <>
      <section className="space-y-3 rounded-md border p-4" data-testid="properties-test-cutover">
        <h3 className="font-semibold">
          {props.compactMode ? "3A. Permanent isolated test transfer" : "Phase 6 — Permanent isolated test transfer"}
        </h3>
        <p className="text-sm">
          Only genuinely unreceived OTW containers move. Supplier balances, dedicated trading accounts and parent
          settings are transferred in the same transaction. Received, sold, deleted, already-linked and separate
          supplier-partner history stays untouched.
        </p>
        <TestCutoverStatusNotes isPending={status.isPending} error={status.error} data={status.data} />
        <Button
          variant="outline"
          type="button"
          disabled={commit.isPending || status.isFetching}
          onClick={() => void check()}
        >
          {status.isFetching ? "Checking transfer status…" : "Check test transfer status"}
        </Button>
        {status.data?.enabled && !result && (
          <p role="status" className="text-sm">
            No permanent test transfer recorded. Status check is read-only; use the permanent transfer form after
            completing the reviews.
          </p>
        )}
        {result ? (
          <TestCutoverCommittedResult result={result} erpCompanyId={props.erpCompanyId} onDownload={download} />
        ) : (
          status.data?.enabled && (
            <>
              {!ready || !otw ? (
                <TestCutoverBlockerList blockers={testCutoverBlockers(props)} compactMode={props.compactMode} />
              ) : (
                <TestCutoverApprovalForm
                  otw={otw}
                  pending={commit.isPending}
                  canCommit={canCommit}
                  {...approval.fields}
                  reviewed={reviewed}
                  onReviewedChange={approval.onReviewedChange}
                  onStart={start}
                />
              )}
              {commit.error && (
                <p role="alert" className="text-destructive text-sm">
                  {commit.error.message} Check status before attempting again.
                  <ErrorHelpButton />
                </p>
              )}
            </>
          )
        )}
      </section>
      <PropertiesProductionCutoverPanel
        erpCompanyId={props.erpCompanyId}
        asOf={props.asOf}
        otw={otw}
        parent={parent}
        ready={ready}
        provisioningEvidence={values.provisioningEvidence}
      />
    </>
  );
}
