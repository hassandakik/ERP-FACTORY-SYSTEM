import { useSackReviewApproval } from "./useSackReviewGuard";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { confirmAction } from "@/components/ConfirmHost";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson } from "./retailInventoryTypes";
import type { SackContentsRecord } from "./RetailSackContents";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

type AllocationLine = {
  rowNumber: number;
  quantity: number;
  unitCostFloor: string;
  higherCostQuantity: number;
  totalCost: string;
};
type Plan = {
  version: number;
  fingerprint: string;
  locationId: number;
  baseTotal: string;
  quantity: number;
  itemRows: number;
  averageCost: string;
  ledgerValue: string;
  allocation: { lines: AllocationLine[] };
};
type SubmissionProps = {
  companyId: number;
  record: SackContentsRecord & { submissionAvailable?: boolean };
  canPost: boolean;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
};
export function RetailSackSubmissionReview(props: SubmissionProps) {
  const { record, canPost } = props;
  const view = useSubmission(props);
  const { open, setOpen, error, setPage, preview, busy } = view;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h4 className="font-semibold">Review cost allocation and submit sack</h4>
      <p className="text-sm text-muted-foreground">
        The server allocates the original sack value across every physical piece. Submission transfers the pending asset
        to receiving inventory, without another supplier credit.
      </p>
      <Button
        variant="outline"
        disabled={busy || !record.contents?.length}
        onClick={() => {
          setOpen(true);
          setPage(0);
          if (open) void preview.refetch();
        }}
      >
        {preview.isFetching ? "Calculating…" : "Review saved allocation"}
      </Button>
      {open && preview.isError && (
        <p role="alert" className="text-sm text-destructive">
          {preview.error.message}
        </p>
      )}
      <ReviewedAllocation props={props} view={view} />
      {canPost && !record.submissionAvailable && (
        <p className="text-sm text-muted-foreground">
          Stock submission is disabled until receiving-stock protections and accounting verification are complete.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

function useSubmission({ companyId, record, canPost, disabled, onBusyChange }: SubmissionProps) {
  const { selectedCompany } = useCompany();
  const active = selectedCompany?.id === companyId;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const base = `/api/retail/sack-intake/${record.operationId}`;
  const preview = useQuery<Plan>({
    queryKey: ["retail-sack-allocation", companyId, record.operationId, record.version],
    queryFn: () => getJson(base + "/allocation"),
    enabled: active && open && record.status === "pending",
    retry: false,
  });
  const submit = useMutation({
    mutationFn: async (plan: Plan) => {
      if (
        !active ||
        !canPost ||
        !record.submissionAvailable ||
        record.status !== "pending" ||
        plan.version !== record.version
      )
        throw Error("Submission unavailable or sack changed; review the current contents");
      return (
        await apiRequest("POST", base + "/submit", {
          expectedVersion: plan.version,
          allocationFingerprint: plan.fingerprint,
          confirmPhysicalCount: true,
        })
      ).json();
    },
    onMutate: () => {
      onBusyChange(true);
      setError("");
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId, record.operationId] }),
        queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
        invalidateCompanyApiFamily(queryClient, "/api/daybook", companyId),
        invalidateCompanyApiFamily(queryClient, "/api/vouchers", companyId),
      ]);
    },
    onError: (e) => setError(e.message),
    onSettled: () => onBusyChange(false),
  });
  const plan = preview.data;
  const reviewIsCurrent = useSackReviewApproval(
    companyId,
    active && canPost && open && !preview.isError,
    plan,
    disabled || preview.isFetching
  );
  const busy = disabled || submit.isPending || !active;
  const pageIndex = allocationPage(page, plan);
  return { open, setOpen, error, setPage, preview, submit, plan, reviewIsCurrent, busy, pageIndex };
}

function AllocationBreakdown({
  record,
  plan,
  pageIndex,
  setPage,
}: {
  record: SackContentsRecord;
  plan: Plan;
  pageIndex: number;
  setPage: (n: number) => void;
}) {
  const names = new Map((record.contents ?? []).map((row) => [row.rowNumber, row.name]));
  return (
    <>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded border p-2">
          Total cost (USD)<strong className="block">{plan.baseTotal}</strong>
        </div>
        <div className="rounded border p-2">
          Pieces<strong className="block">{plan.quantity.toLocaleString()}</strong>
        </div>
        <div className="rounded border p-2">
          Average / piece<strong className="block">{plan.averageCost}</strong>
        </div>
        <div className="rounded border p-2">
          Journal value<strong className="block">{plan.ledgerValue}</strong>
        </div>
      </div>
      <div className="overflow-x-auto">
        <MobileCardsTable className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th>Item</th>
              <th>Qty</th>
              <th>Base unit cost</th>
              <th>Extra micro-units</th>
              <th>Exact line cost</th>
            </tr>
          </thead>
          <tbody>
            {plan.allocation.lines.slice(pageIndex * 50, pageIndex * 50 + 50).map((line) => (
              <tr key={line.rowNumber} className="border-b">
                <td className="p-2">{names.get(line.rowNumber) ?? `Row #${line.rowNumber}`}</td>
                <td>{line.quantity}</td>
                <td>{line.unitCostFloor}</td>
                <td>{line.higherCostQuantity}</td>
                <td>{line.totalCost}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      </div>
      <p className="text-xs text-muted-foreground">
        Each extra micro-unit adds USD 0.000001 to one piece, so the exact allocated costs sum to the original sack
        value.
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={!pageIndex} onClick={() => setPage(pageIndex - 1)}>
          Previous
        </Button>
        <span className="text-sm">
          Page {pageIndex + 1} of {Math.max(1, Math.ceil(plan.itemRows / 50))}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={(pageIndex + 1) * 50 >= plan.itemRows}
          onClick={() => setPage(pageIndex + 1)}
        >
          Next
        </Button>
      </div>
    </>
  );
}

function ReviewedAllocation({ props, view }: { props: SubmissionProps; view: ReturnType<typeof useSubmission> }) {
  const { canPost, record } = props;
  const { open, plan, pageIndex, setPage, busy, preview, submit, reviewIsCurrent } = view;
  if (!open || !plan) return null;
  return (
    <>
      <AllocationBreakdown record={record} plan={plan} pageIndex={pageIndex} setPage={setPage} />
      {canPost && (
        <Button
          disabled={busy || !record.submissionAvailable || plan.version !== record.version || preview.isFetching}
          onClick={async () => {
            if (
              (await confirmAction({
                title: "Submit this counted sack to receiving inventory?",
                description: `Confirm the physical count of ${plan.quantity} pieces. USD ${plan.ledgerValue} moves from pending inventory to receiving inventory. No new supplier credit is created.`,
                confirmText: "Submit sack",
                tone: "warning",
              })) &&
              (await reviewIsCurrent())
            )
              submit.mutate(plan);
          }}
        >
          {submit.isPending ? "Submitting…" : "Submit sack"}
        </Button>
      )}
    </>
  );
}

function allocationPage(page: number, plan: Plan | undefined) {
  return Math.min(page, Math.max(0, Math.ceil((plan?.allocation.lines.length ?? 0) / 50) - 1));
}
