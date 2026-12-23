import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCan } from "@/hooks/useCan";
import { useCompany, type Company } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { readJson } from "@/pages/pos/retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { retailLedgerApi } from "@/lib/api/retailLedger";
import {
  InventoryBalanceSummary,
  TrackedSackValuation,
  PendingSackLedger,
  LocationLedger,
  type InventoryReconciliation,
} from "./RetailInventoryBalances";
import { getAppDate } from "@/lib/queryClientGetAppDate";
interface OpeningPlan {
  openingDate: string;
  subLedgerValue: string;
  ledgerBalance: string;
  amount: string;
  stockRows: number;
  laterDocuments: number;
  alreadyApplied: { openingDate: string; voucherId: number | null } | null;
  blockers: string[];
  planHash: string;
}

const DATE_INPUT = { type: "date", "aria-label": "Opening Date" } as const;
export function InventoryLedgerAccess({ companyKey }: { companyKey: number }) {
  const { selectedCompany, isCheckingCompanySession } = useCompany();
  const role = selectedCompany?.role;
  const unrestricted =
    !isCheckingCompanySession &&
    isRetailCompanyMember(selectedCompany, companyKey) &&
    !!role &&
    !hasRolePermission(role, "pos.terminal");
  const accounting = useCan("erp.vouchers", "view", { featureKey: "mod_accounting", legacyAllowed: unrestricted });
  const cost = useCan("retail.stock_items", "view", { featureKey: "fld_cost_price", legacyAllowed: unrestricted });
  const owner = hasRolePermission(role, "company.owner_or_developer");
  const vouchers = useCan("erp.vouchers", "create", {
    featureKey: "act_create_voucher",
    legacyAllowed: unrestricted && owner,
  });
  const recordChanges = useExistingRecordChangeAccess();
  if (!unrestricted || !accounting.allowed || !cost.allowed) return null;
  const canApply = vouchers.allowed && recordChanges.allowed;
  return (
    <InventoryLedgerCard
      key={companyKey + "-" + role + "-" + canApply}
      companyKey={companyKey}
      role={role}
      canPreview={owner}
      canApply={canApply}
    />
  );
}

function InventoryLedgerCard({
  companyKey,
  role,
  canPreview,
  canApply,
}: {
  companyKey: number;
  role: string;
  canPreview: boolean;
  canApply: boolean;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { openingDate, setOpeningDate, plan, preview, apply, reconciliation } = useInventoryOpening(
    companyKey,
    role,
    canApply
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("retail.retailLedgerPanel.retailInventoryInTheLedger")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <InventoryBalanceSummary reconciliation={reconciliation} />
        <TrackedSackValuation control={reconciliation?.sackValuation} />
        <PendingSackLedger control={reconciliation?.pendingSackControl} />
        <LocationLedger control={reconciliation?.locationControl} />
        {reconciliation?.opening ? (
          <div>
            {tNode("retail.retailLedgerPanel.openingAppliedOn", { openingDate: reconciliation.opening.openingDate })}
          </div>
        ) : canPreview && reconciliation ? (
          <>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <Input {...DATE_INPUT} value={openingDate} onChange={(event) => setOpeningDate(event.target.value)} />
              <Button variant="outline" disabled={preview.isPending} onClick={() => preview.mutate()}>
                {t("retail.retailLedgerPanel.previewOpening")}
              </Button>
              {canApply && (
                <Button disabled={!plan || plan.blockers.length > 0 || apply.isPending} onClick={() => apply.mutate()}>
                  {t("retail.retailLedgerPanel.applyOpening")}
                </Button>
              )}
            </div>
            {plan ? (
              <div className="rounded-md border p-2 text-xs">
                {tNode("retail.retailLedgerPanel.stockRowsLedgerOpeningJournal", {
                  subLedgerValue: plan.subLedgerValue,
                  stockRows: plan.stockRows,
                  ledgerBalance: plan.ledgerBalance,
                  amount: plan.amount,
                })}
                {plan.blockers.length ? <div className="text-destructive">{plan.blockers.join(", ")}</div> : null}
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function isRetailCompanyMember(company: Company | null | undefined, companyKey: number) {
  return company?.id === companyKey && company.companyType === "retail" && company.assignedLocationId == null;
}
function useInventoryOpening(companyKey: number, role: string, canApply: boolean) {
  const { t } = useModuleTranslation(retailCatalog);
  const { toast } = useToast();
  const [openingDate, setOpeningDate] = useState(getAppDate);
  const [plan, setPlan] = useState<OpeningPlan | null>(null);

  const reconciliationQuery = useQuery<InventoryReconciliation>({
    queryKey: ["retail-inventory-reconciliation", companyKey, role],
    queryFn: () => readJson(retailLedgerApi.inventoryReconciliation),
    staleTime: 15_000,
  });

  const preview = useMutation({
    mutationFn: async () => readJson<OpeningPlan>(retailLedgerApi.previewOpening(openingDate)),
    onSuccess: (result) => setPlan(result),
    onError: (error: Error) =>
      toast({
        title: t("retail.retailLedgerPanel.couldNotPreviewTheOpening"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const apply = useMutation({
    mutationFn: async () => {
      if (!canApply) throw new Error("Opening voucher permission is required.");
      if (!plan) throw new Error("Preview the opening first");
      return (
        await apiRequest("POST", retailLedgerApi.applyOpening, {
          openingDate: plan.openingDate,
          planHash: plan.planHash,
          confirm: true,
        })
      ).json();
    },
    onSuccess: async () => {
      setPlan(null);
      await queryClient.invalidateQueries({ queryKey: ["retail-inventory-reconciliation"] });
      toast({ title: t("retail.retailLedgerPanel.retailInventoryOpeningApplied") });
    },
    onError: (error: Error) =>
      toast({
        title: t("retail.retailLedgerPanel.couldNotApplyTheOpening"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const reconciliation = reconciliationQuery.data;
  return { openingDate, setOpeningDate, plan, preview, apply, reconciliation };
}
