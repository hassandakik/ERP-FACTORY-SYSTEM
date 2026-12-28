import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { PaginationBar } from "@/components/PaginationBar";
import { ErrorText } from "@/components/error-help/ErrorText";
import { useSackReviewApproval } from "./useSackReviewGuard";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { confirmAction } from "@/components/ConfirmHost";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson } from "./retailInventoryTypes";
import type { SackContentsRecord } from "./RetailSackContents";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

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
  const { t } = useModuleTranslation(retailCatalog);

  const { record, canPost } = props;
  const view = useSubmission(props);
  const { open, setOpen, error, preview, busy } = view;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h4 className="font-semibold">{t("retail.retailSackSubmissionReview.reviewCostAllocationAndSubmitSack")}</h4>
      <p className="text-sm text-muted-foreground">
        {t("retail.retailSackSubmissionReview.theServerAllocatesTheOriginalSack")}
      </p>
      <Button
        variant="outline"
        disabled={busy || !record.contents?.length}
        onClick={() => {
          setOpen(true);
          if (open) void preview.refetch();
        }}
      >
        {preview.isFetching ? t("retail.calculating") : t("retail.reviewSavedAllocation")}
      </Button>
      {open && preview.isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {preview.error.message}
        </ErrorText>
      )}
      <ReviewedAllocation props={props} view={view} />
      {canPost && !record.submissionAvailable && (
        <p className="text-sm text-muted-foreground">
          {t("retail.retailSackSubmissionReview.stockSubmissionIsDisabledUntilReceiving")}
        </p>
      )}
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
    </section>
  );
}

function useSubmission({ companyId, record, canPost, disabled, onBusyChange }: SubmissionProps) {
  const { t } = useModuleTranslation(retailCatalog);
  const { selectedCompany } = useCompany();
  const active = selectedCompany?.id === companyId;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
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
        throw Error(t("retail.submissionUnavailableOrSack"));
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
        invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId),
        invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId),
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
  return { open, setOpen, error, preview, submit, plan, reviewIsCurrent, busy };
}

function AllocationBreakdown({ record, plan }: { record: SackContentsRecord; plan: Plan }) {
  const { t } = useModuleTranslation(retailCatalog);

  const paging = useClientTablePagination(plan.allocation.lines.length, 50);
  const names = new Map((record.contents ?? []).map((row) => [row.rowNumber, row.name]));
  return (
    <>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded border p-2">
          {t("retail.retailSackSubmissionReview.totalCostUsd")}
          <strong className="block">{plan.baseTotal}</strong>
        </div>
        <div className="rounded border p-2">
          {t("retail.retailSackSubmissionReview.pieces")}
          <strong className="block">{plan.quantity.toLocaleString()}</strong>
        </div>
        <div className="rounded border p-2">
          {t("retail.retailSackSubmissionReview.averagePiece")}
          <strong className="block">{plan.averageCost}</strong>
        </div>
        <div className="rounded border p-2">
          {t("retail.retailSackSubmissionReview.journalValue")}
          <strong className="block">{plan.ledgerValue}</strong>
        </div>
      </div>
      <DataTable
        columns={[
          {
            id: "item",
            header: t("retail.item"),
            cell: (line) => names.get(line.rowNumber) ?? `Row #${line.rowNumber}`,
          },
          { id: "qty", header: t("retail.qty"), cell: (line) => line.quantity },
          { id: "base", header: t("retail.baseUnitCost"), cell: (line) => line.unitCostFloor },
          { id: "extra", header: t("retail.extraMicroUnits"), cell: (line) => line.higherCostQuantity },
          { id: "total", header: t("retail.exactLineCost"), cell: (line) => line.totalCost },
        ]}
        rows={paging.paginate(plan.allocation.lines)}
        rowKey={(line) => line.rowNumber}
      />
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSackSubmissionReview.eachExtraMicroUnitAddsUsd")}
      </p>
      <PaginationBar
        page={paging.page}
        pageSize={paging.pageSize}
        totalPages={paging.totalPages}
        total={plan.allocation.lines.length}
        onPageChange={paging.setPage}
        noun={t("retail.items")}
      />
    </>
  );
}

function ReviewedAllocation({ props, view }: { props: SubmissionProps; view: ReturnType<typeof useSubmission> }) {
  const { t } = useModuleTranslation(retailCatalog);
  const { canPost, record } = props;
  const { open, plan, busy, preview, submit, reviewIsCurrent } = view;
  if (!open || !plan) return null;
  return (
    <>
      <AllocationBreakdown record={record} plan={plan} />
      {canPost && (
        <Button
          disabled={busy || !record.submissionAvailable || plan.version !== record.version || preview.isFetching}
          onClick={voidAsync(async () => {
            if (
              (await confirmAction({
                title: t("retail.submitThisCountedSack"),
                description: t("retail.confirmThePhysicalCount", {
                  quantity: plan.quantity,
                  ledgerValue: plan.ledgerValue,
                }),
                confirmText: t("retail.submitSack"),
                tone: "warning",
              })) &&
              (await reviewIsCurrent())
            )
              submit.mutate(plan);
          })}
        >
          {submit.isPending ? t("retail.submitting") : t("retail.submitSack")}
        </Button>
      )}
    </>
  );
}
