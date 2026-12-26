import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { errorToast } from "@/lib/errorToast";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Layers3 } from "lucide-react";
import type {
  CostCenterCatalog,
  SourceCostCenterAllocation,
  VoucherExpenseEntry,
  VoucherExpenseEntries,
} from "@/api/costCentersApi";
import { readCostCenterApi, writeCostCenterApi } from "@/api/costCentersApi";
import { CostCenterEntryEditorDialog, d, money, apiError, type DraftSplit } from "./CostCenterEntryEditorDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog, financialText as t } from "@/i18n/catalog/financial";

/** Before the reviewed cost-center migrations are applied the API answers 503. */
function notInstalled(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === "COST_CENTERS_NOT_INSTALLED";
}
/**
 * The server owns page permissions (ERP Accounts grant, Factory Voucher vs
 * Daybook ownership). A denial means this viewer may not see the panel at all.
 */
export function costCenterAccessDenied(e: unknown): boolean {
  return (e as { status?: unknown } | null)?.status === 403;
}

export function CostCenterEntryEditor({
  entry,
  onClose,
  onSaved,
  apiBase,
  sourceType = "voucher_entry",
}: {
  entry: VoucherExpenseEntry;
  onClose: () => void;
  onSaved: () => Promise<void>;
  apiBase: string;
  sourceType?: "voucher_entry" | "factory_daybook";
}) {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const companyId = selectedCompany?.id;
  const role = selectedCompany?.role || "";
  const canEdit = hasRolePermission(role, "system.developer");
  const [draft, setDraft] = useState<DraftSplit[]>([]);
  const [reason, setReason] = useState("Allocate cost center");
  const [dirty, setDirty] = useState(false);
  const key = [apiBase, companyId, sourceType, entry.entryId];
  const {
    data: source,
    isLoading: loadingSource,
    error: sourceError,
  } = useQuery<SourceCostCenterAllocation>({
    queryKey: key,
    queryFn: () =>
      readCostCenterApi<SourceCostCenterAllocation>(apiBase + "/allocations/" + sourceType + "/" + entry.entryId),
    enabled: !!companyId,
  });
  const { data: catalog, isLoading: loadingCatalog } = useQuery<CostCenterCatalog>({
    queryKey: [apiBase, companyId, true],
    queryFn: () => readCostCenterApi<CostCenterCatalog>(apiBase + "?includeArchived=true"),
    enabled: !!companyId,
    staleTime: 30000,
  });
  useEffect(() => {
    if (!source || dirty) return;
    setDraft(
      source.splits.map((s) => ({
        costCenterId: String(s.costCenterId),
        amountNative: s.amountNative,
      }))
    );
  }, [source, dirty]);
  const hasAutoSplits = source?.splits.some((s) => s.allocationOrigin === "AUTO") ?? false;
  const nativeTotal = d(source?.totalNative || entry.amountNative);
  const baseTotal = d(source?.totalBase || entry.amountBase);
  const usedNative = useMemo(
    () => draft.reduce((sum, split) => sum.plus(d(split.amountNative)), new Decimal(0)),
    [draft]
  );
  const remainder = nativeTotal.minus(usedNative);
  const duplicated =
    new Set(draft.map((s) => s.costCenterId).filter(Boolean)).size !== draft.filter((s) => s.costCenterId).length;
  const invalid = draft.some(
    (s) => !s.costCenterId || !/^(?:0|[1-9]\d{0,13})(?:\.\d{1,6})?$/.test(s.amountNative) || !d(s.amountNative).gt(0)
  );
  const archived = new Set((catalog?.costCenters || []).filter((c) => !c.active).map((c) => String(c.id)));
  const includesArchived = draft.some((s) => archived.has(s.costCenterId));
  const valid =
    !invalid &&
    !duplicated &&
    !includesArchived &&
    !remainder.lt(0) &&
    !baseTotal.lt(0) &&
    nativeTotal.gt(0) &&
    reason.trim().length >= 3 &&
    reason.trim().length <= 500;
  function change(index: number, update: Partial<DraftSplit>) {
    setDirty(true);
    setDraft((old) => old.map((item, i) => (i === index ? { ...item, ...update } : item)));
  }
  function toPayload() {
    let allocatedBase = new Decimal(0);
    const splits = draft.map((s, i) => {
      const native = d(s.amountNative);
      let base = native.times(baseTotal).div(nativeTotal).toDecimalPlaces(6);
      // Eliminate any final rounding remainder when the entire native amount is assigned.
      if (i === draft.length - 1 && remainder.eq(0)) base = baseTotal.minus(allocatedBase);
      allocatedBase = allocatedBase.plus(base);
      return {
        costCenterId: Number(s.costCenterId),
        amountNative: native.toFixed(6),
        amountBase: base.toFixed(6),
        costTreatment: entry.costTreatment,
      };
    });
    return { reason: reason.trim(), splits };
  }
  const save = useMutation({
    mutationFn: () =>
      writeCostCenterApi("PUT", apiBase + "/allocations/" + sourceType + "/" + entry.entryId, toPayload()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [apiBase, companyId] });
      await onSaved();
      toast({ title: t("financial.costCentersSaved"), description: t("financial.postedVoucherAccount") });
      onClose();
    },
    onError: (e) => toast(errorToast(t("financial.cannotSaveAllocation"), apiError(e))),
  });
  return (
    <CostCenterEntryEditorDialog
      save={save}
      onClose={onClose}
      entry={entry}
      loadingSource={loadingSource}
      loadingCatalog={loadingCatalog}
      sourceError={sourceError}
      nativeTotal={nativeTotal}
      baseTotal={baseTotal}
      hasAutoSplits={hasAutoSplits}
      draft={draft}
      change={change}
      canEdit={canEdit}
      catalog={catalog}
      setDirty={setDirty}
      setDraft={setDraft}
      usedNative={usedNative}
      remainder={remainder}
      duplicated={duplicated}
      includesArchived={includesArchived}
      reason={reason}
      setReason={setReason}
      source={source}
      valid={valid}
    />
  );
}

/** Reuses the authoritative posted voucher lines in both ERP Voucher Detail and Daybook dialog. */
export function VoucherCostCenters({ voucherId }: { voucherId: number }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  const { selectedCompany } = useCompany();
  const isFactory = useAppMode() === "factory";
  const apiBase = isFactory ? "/api/factory/cost-centers" : "/api/cost-centers";
  const companyId = selectedCompany?.id;
  const role = selectedCompany?.role || "";
  const canEdit = hasRolePermission(role, "system.developer");
  // Inline voucher allocations are an advanced developer-only view.
  const canRead = hasRolePermission(role, "system.developer");
  const [selected, setSelected] = useState<VoucherExpenseEntry | null>(null);
  const key = [apiBase, companyId, "voucher", voucherId, "entries"];
  const { data, isLoading, isError, error, refetch } = useQuery<VoucherExpenseEntries>({
    queryKey: key,
    queryFn: () => readCostCenterApi<VoucherExpenseEntries>(apiBase + "/voucher/" + voucherId + "/entries"),
    enabled: canRead && !!companyId && Number.isInteger(voucherId) && voucherId > 0,
    staleTime: 30000,
  });
  const entries = data?.entries || [];
  if (!canRead) return null;
  if (isLoading) return <p className="text-xs text-muted-foreground">{t("financial.loadingCostCenter")}</p>;
  if (isError && (notInstalled(error) || costCenterAccessDenied(error))) return null;
  if (isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        {tNode("financial.costCenterAllocations", { apiError: apiError(error) })}
        <ErrorHelpButton />
      </p>
    );
  if (!entries.length) return null;
  return (
    <section className="rounded-md border p-3 space-y-3" aria-label={t("financial.voucherCostCenter")}>
      <div className="flex flex-wrap justify-between items-center gap-2">
        <CostCentersSection isFactory={isFactory} />
      </div>
      <div className="space-y-2">
        {entries.map((entry) => {
          const unallocated = d(entry.amountNative).minus(d(entry.allocatedNative));
          return (
            <div
              key={entry.entryId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/30 p-2 text-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {entry.accountName} <span className="text-xs text-muted-foreground">#{entry.entryId}</span>
                </div>
                {entry.costTreatment === "INVENTORY_COST" && (
                  <p className="text-xs text-muted-foreground">{t("financial.inventoryCostNot")}</p>
                )}
                <div className="text-xs text-muted-foreground">
                  {tNode("financial.unallocatedText", {
                    money: money(entry.amountNative, entry.currency),
                    money2: money(unallocated.toString(), entry.currency),
                  })}
                </div>
              </div>
              {entry.allocationCount > 0 && (
                <Badge variant="secondary">
                  {tNode("financial.assignedLabel", { allocationCount: entry.allocationCount })}
                </Badge>
              )}
              <Button size="sm" variant="outline" onClick={() => setSelected(entry)}>
                {canEdit ? t("financial.assignSplit") : t("financial.view")}
              </Button>
            </div>
          );
        })}
      </div>
      {selected && (
        <CostCenterEntryEditor
          key={selected.entryId}
          entry={selected}
          apiBase={apiBase}
          onClose={() => setSelected(null)}
          onSaved={async () => {
            await refetch();
          }}
        />
      )}
    </section>
  );
}

function CostCentersSection({ isFactory }: { isFactory: boolean }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <div>
      <h3 className="text-sm font-semibold flex items-center gap-2">
        <Layers3 className="h-4 w-4" /> {t("financial.costCenters")}
      </h3>
      <p className="text-xs text-muted-foreground">
        {tNode("financial.assignedEligible", { value: isFactory ? ` ${t("financial.factoryInventoryCost")}` : "" })}
      </p>
    </div>
  );
}
