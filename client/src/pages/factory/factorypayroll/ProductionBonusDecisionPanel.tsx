import { ErrorText } from "@/components/error-help/ErrorText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { Check, Loader2, Target, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface Allocation {
  allocationId: number;
  runId: number;
  productionDate: string;
  positionId: number;
  positionName: string;
  targetBales: number;
  actualBales: number;
  extraBales: number;
  rate: number;
  bonusPool: number;
  memberCount: number;
  workerId: number;
  workerName: string;
  amount: number;
  decisionStatus: "PENDING" | "APPROVED" | "REJECTED";
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}

interface BonusDetails {
  totals: {
    approved: number;
    pending: number;
    rejected: number;
    totalSuggested: number;
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
  };
  allocations: Allocation[];
}

export interface ProductionBonusDecisionResult {
  details: BonusDetails;
  otherBonus: number;
  totalBonus: number;
  netSalary: number;
  affected: number;
}

function money(value: number) {
  return Number(value || 0).toFixed(2);
}

function decisionBadge(status: Allocation["decisionStatus"]) {
  if (status === "APPROVED") {
    return (
      <Badge variant="success">
        <FactoryPayrollMessage k="factory-payroll.approved" />
      </Badge>
    );
  }
  if (status === "REJECTED")
    return (
      <Badge variant="destructive">
        <FactoryPayrollMessage k="factory-payroll.rejected" />
      </Badge>
    );
  return (
    <Badge variant="outline">
      <FactoryPayrollMessage k="factory-payroll.pending3" />
    </Badge>
  );
}

export function ProductionBonusDecisionPanel({
  payrollId,
  payrollStatus,
  onChanged,
}: {
  payrollId: number;
  payrollStatus: string;
  onChanged?: (result: ProductionBonusDecisionResult) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const queryClient = useQueryClient();
  const queryKey = ["/api/factory/payroll", payrollId, "production-bonuses"];

  const { data, isLoading, isError, error } = useQuery<BonusDetails>({
    queryKey,
    queryFn: async () => {
      const response = await fetch(`/api/factory/payroll/${payrollId}/production-bonuses`, { credentials: "include" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || t("factory-payroll.failedToLoadProduction"));
      return body as BonusDetails;
    },
    staleTime: 0,
  });

  const decisionMutation = useMutation({
    mutationFn: async ({
      decision,
      items,
      all,
    }: {
      decision: "APPROVED" | "REJECTED";
      items?: { runId: number; workerId: number }[];
      all?: boolean;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await loadResponse(payrollId, decision, items, all);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || t("factory-payroll.failedToUpdateProduction"));
      return body as ProductionBonusDecisionResult;
    },
    onSuccess: async (result, variables) => {
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["/api/factory/payroll"] });
      onChanged?.(result);
      toast({
        title:
          variables.decision === "APPROVED"
            ? t("factory-payroll.productionBonusApproved")
            : t("factory-payroll.productionBonusRejected"),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-payroll.productionBonusUpdateFailed") }),
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-3 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-payroll.loadingProductionBonusSuggesti")}
      </div>
    );
  }
  if (isError) {
    return (
      <ErrorText className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
        {(error as Error)?.message || t("factory-payroll.couldNotLoadProduction")}
      </ErrorText>
    );
  }

  const details = data ?? {
    totals: {
      approved: 0,
      pending: 0,
      rejected: 0,
      totalSuggested: 0,
      pendingCount: 0,
      approvedCount: 0,
      rejectedCount: 0,
    },
    allocations: [],
  };
  const canDecide = payrollStatus === "DRAFT";

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3" data-testid="production-bonus-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ProductionBonusSection />
        {details.totals.pendingCount > 0 && canDecide && recordChanges.allowed && (
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={decisionMutation.isPending}
              onClick={() => decisionMutation.mutate({ decision: "REJECTED", all: true })}
              data-testid="button-reject-all-production-bonuses"
            >
              <X className="me-1 h-3.5 w-3.5" /> {t("factory-payroll.rejectAll")}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={decisionMutation.isPending}
              onClick={() => decisionMutation.mutate({ decision: "APPROVED", all: true })}
              data-testid="button-approve-all-production-bonuses"
            >
              <Check className="me-1 h-3.5 w-3.5" /> {t("factory-payroll.approveAll")}
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-md border bg-background p-2">
          <div className="text-[11px] uppercase text-muted-foreground">{t("factory-payroll.suggested")}</div>
          <div className="font-mono text-sm font-bold">${money(details.totals.totalSuggested)}</div>
        </div>
        <div className="rounded-md border bg-background p-2">
          <div className="text-[11px] uppercase text-muted-foreground">{t("factory-payroll.approved")}</div>
          <div className="font-mono text-sm font-bold text-success-soft-foreground">
            ${money(details.totals.approved)}
          </div>
        </div>
        <div className="rounded-md border bg-background p-2">
          <div className="text-[11px] uppercase text-muted-foreground">{t("factory-payroll.pending3")}</div>
          <div className="font-mono text-sm font-bold">${money(details.totals.pending)}</div>
        </div>
        <div className="rounded-md border bg-background p-2">
          <div className="text-[11px] uppercase text-muted-foreground">{t("factory-payroll.rejected")}</div>
          <div className="font-mono text-sm font-bold text-muted-foreground">${money(details.totals.rejected)}</div>
        </div>
      </div>

      {details.allocations.length === 0 ? (
        <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          {t("factory-payroll.noProductionBonusWas")}
        </div>
      ) : (
        <div className="max-h-64 space-y-2 overflow-y-auto pe-1">
          {details.allocations.map((allocation) => (
            <div key={allocation.allocationId} className="rounded-lg border bg-background p-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">
                    {allocation.positionName} · {allocation.productionDate}
                  </div>
                  <TargetActualExtraExtraSection allocation={allocation} />
                  <div className="text-[11px] text-muted-foreground">
                    {tNode("factory-payroll.teamPoolWorkers", {
                      count: Number(allocation.memberCount),
                      money: money(allocation.bonusPool),
                      memberCount: allocation.memberCount,
                    })}
                  </div>
                </div>
                <div className="text-end">
                  <div className="font-mono text-base font-bold">${money(allocation.amount)}</div>
                  {decisionBadge(allocation.decisionStatus)}
                </div>
              </div>

              {canDecide && recordChanges.allowed && (
                <div className="mt-2 flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={decisionMutation.isPending || allocation.decisionStatus === "REJECTED"}
                    onClick={() =>
                      decisionMutation.mutate({
                        decision: "REJECTED",
                        items: [{ runId: allocation.runId, workerId: allocation.workerId }],
                      })
                    }
                    data-testid={`button-reject-production-bonus-${allocation.allocationId}`}
                  >
                    {t("factory-payroll.reject")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={decisionMutation.isPending || allocation.decisionStatus === "APPROVED"}
                    onClick={() =>
                      decisionMutation.mutate({
                        decision: "APPROVED",
                        items: [{ runId: allocation.runId, workerId: allocation.workerId }],
                      })
                    }
                    data-testid={`button-approve-production-bonus-${allocation.allocationId}`}
                  >
                    {t("factory-payroll.approve")}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!canDecide && details.allocations.length > 0 && (
        <div className="text-[11px] text-muted-foreground">{t("factory-payroll.productionBonusDecisionsAre")}</div>
      )}
    </div>
  );
}

function ProductionBonusSection() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex items-center gap-2">
      <Target className="h-4 w-4 text-primary" />
      <div>
        <div className="text-sm font-semibold">{t("factory-payroll.productionBonus")}</div>
        <div className="text-xs text-muted-foreground">{t("factory-payroll.calculatedFromSavedPosition")}</div>
      </div>
    </div>
  );
}

async function loadResponse(
  payrollId: number,
  decision: string,
  items: { runId: number; workerId: number }[] | undefined,
  all: boolean | undefined
) {
  return await factoryApiRequest("POST", `/api/factory/payroll/${payrollId}/production-bonuses/decision`, {
    decision,
    items: items ?? [],
    all: all === true,
  });
}

function TargetActualExtraExtraSection({ allocation }: { allocation: Allocation }) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="mt-0.5 text-[11px] text-muted-foreground">
      {tNode("factory-payroll.targetActualExtraExtra", {
        targetBales: allocation.targetBales,
        actualBales: allocation.actualBales,
        extraBales: allocation.extraBales,
        money: money(allocation.rate),
      })}
    </div>
  );
}
