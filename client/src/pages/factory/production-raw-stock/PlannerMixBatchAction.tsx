import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { formatNumber } from "@/lib/formatNumber";
import {
  assertCompanyReadSnapshot,
  captureCompanyReadSnapshot,
  type CompanyReadSnapshot,
} from "@/lib/companyCacheScope";
import { queryClient } from "@/lib/queryClient";
import { apiRequest, type FixedProductionPlannerDialogProps } from "./FixedProductionPlannerDialogTypes";
import { buildPlannerMixDraft, type PlannerMixDraft } from "./plannerMixBatchSources";
import type { FixedProductionPlanRow } from "./fixedProductionPlannerCalculations";
import type { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";

type Props = Pick<FixedProductionPlannerDialogProps, "rawStock" | "suppliers" | "onOpenChange"> & {
  rows: FixedProductionPlanRow[];
  tons: number;
  ready: boolean;
  canCreate: boolean;
  tr: ReturnType<typeof useFixedProductionPlannerDialogState>["tr"];
};

export function PlannerMixBatchAction({ rows, tons, ready, canCreate, rawStock, suppliers, tr, onOpenChange }: Props) {
  const { toast } = useToast();
  const active = useRef(false);
  const [review, setReview] = useState<{ draft: PlannerMixDraft; scope: CompanyReadSnapshot } | null>(null);
  const path = API.factory.mixBatches.path;
  const mutation = useMutation({
    mutationFn: async (input: { draft: Extract<PlannerMixDraft, { ok: true }>; scope: CompanyReadSnapshot }) => {
      assertCompanyReadSnapshot(input.scope);
      const response = await apiRequest("POST", path, {
        name: tr("plannerBatchName", { tons: input.draft.tons }),
        onHandOnly: true,
        supplierSources: input.draft.sources.map(({ supplierId, weightKg }) => ({ supplierId, weightKg })),
      });
      return (await response.json()) as { batchCode: string };
    },
    onSuccess: (batch) => {
      void queryClient.invalidateQueries({ queryKey: [path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      toast({ title: tr("plannerBatchCreated"), description: tr("plannerBatchSuccess", { code: batch.batchCode }) });
      onOpenChange(false);
    },
    onSettled: () => {
      active.current = false;
    },
  });

  if (!canCreate) return null;
  if (!review)
    return (
      <Button
        type="button"
        disabled={!ready}
        onClick={() => {
          setReview({
            draft: buildPlannerMixDraft(rows, tons, rawStock, suppliers),
            scope: captureCompanyReadSnapshot(),
          });
        }}
      >
        {tr("createMixBatch")}
      </Button>
    );

  const draft = review.draft;
  const changedTonnage = draft.ok && draft.tons !== tons;
  return (
    <section
      aria-label={tr("plannerBatchReview")}
      className="max-h-56 min-h-0 shrink-0 space-y-2 overflow-y-auto rounded-md border p-3 text-sm"
    >
      {draft.ok ? (
        <>
          <p className="font-medium">
            {tr("plannerBatchTotal", { tons: draft.tons, kg: formatNumber(draft.totalKg, 3) })}
          </p>
          <ul>
            {draft.sources.map((source) => (
              <li key={source.supplierId}>
                {source.category} · {source.supplierName} · {formatNumber(Number(source.weightKg), 3)} kg
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p role="alert">
          {draft.reason === "allocation"
            ? tr("plannerBatchAllocation")
            : tr("plannerBatchShortage", { category: draft.category, kg: formatNumber(draft.missingKg, 3) })}
        </p>
      )}
      {changedTonnage && <p role="alert">{tr("plannerBatchChanged")}</p>}
      {mutation.isError && <p role="alert">{mutation.error.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => {
            mutation.reset();
            setReview(null);
          }}
        >
          {tr("plannerBatchBack")}
        </Button>
        {draft.ok && (
          <Button
            type="button"
            disabled={mutation.isPending || changedTonnage}
            onClick={() => {
              if (active.current || changedTonnage) return;
              active.current = true;
              mutation.mutate({ draft, scope: review.scope });
            }}
          >
            {tr("plannerBatchConfirm")}
          </Button>
        )}
      </div>
    </section>
  );
}
