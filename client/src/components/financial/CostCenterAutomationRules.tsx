/**
 * Phase 5 opt-in mapping editor, used by both ERP and Factory Cost Centers.
 * Rules apply only to newly posted eligible expenses. Source amounts are never
 * changed and unallocated portions remain visible.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ErrorText } from "@/components/error-help/ErrorText";
import { useMemo, useState } from "react";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import Decimal from "decimal.js";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Zap } from "lucide-react";
import { readCostCenterApi, writeCostCenterApi, type CostCenter } from "@/api/costCentersApi";
import { CostCenterAutomationRuleRow, type Rule } from "./CostCenterAutomationRuleRow";
import {
  CostCenterAutomationRuleDialog,
  initialForm,
  type DraftSplit,
  type FormState,
  type Account,
} from "./CostCenterAutomationRuleDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog, financialText } from "@/i18n/catalog/financial";
import { useSaveAction } from "@/hooks/use-save-action";

function idFor(rule: Rule): string {
  return [rule.sourceKind, rule.ledgerAccountId ?? "", rule.sourceModule ?? "", rule.factoryTxType ?? ""].join("|");
}
function requestError(error: unknown) {
  return error instanceof Error ? error.message : financialText("financial.couldNotSaveAutomatic");
}

/** A posting no rule could split, waiting to be looked at. */
type RuleFailure = {
  id: number;
  sourceKind: string;
  sourceId: number;
  message: string;
  failureCount: number;
  lastSeen: string;
};

const ruleSchema = z.object({ rule: z.custom<FormState>() });

export function CostCenterAutomationRules({ baseUrl, centers }: { baseUrl: string; centers: CostCenter[] }) {
  const { t } = useModuleTranslation(financialCatalog);
  const { selectedCompany } = useCompany();
  const isFactory = useAppMode() === "factory";
  const companyId = selectedCompany?.id;
  const canWrite = hasRolePermission(selectedCompany?.role, "company.privileged");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const ruleForm = useFormDialogForm(ruleSchema, { rule: initialForm() });
  const [form, setForm] = useFormDialogValue(ruleForm, "rule");
  const { data: accountData, isLoading: accountsLoading } = useQuery<{ accounts: Account[] }>({
    queryKey: [baseUrl, companyId, "automation", "accounts"],
    queryFn: () => readCostCenterApi<{ accounts: Account[] }>(baseUrl + "/automation/accounts"),
    enabled: !!companyId,
    staleTime: 60000,
  });
  const {
    data: ruleData,
    isLoading: rulesLoading,
    isError,
    error,
  } = useQuery<{ rules: Rule[] }>({
    queryKey: [baseUrl, companyId, "automation", "rules"],
    queryFn: () => readCostCenterApi<{ rules: Rule[] }>(baseUrl + "/automation/rules"),
    enabled: !!companyId,
    staleTime: 15000,
  });
  const { data: failureData } = useQuery<{
    failures: RuleFailure[];
  }>({
    queryKey: [baseUrl, companyId, "automation", "failures"],
    queryFn: () =>
      readCostCenterApi<{
        failures: RuleFailure[];
      }>(baseUrl + "/automation/failures"),
    enabled: !!companyId,
    staleTime: 30000,
  });
  const rules = useMemo(() => ruleData?.rules ?? [], [ruleData]);
  const grouped = useMemo(() => {
    const result = new Map<string, Rule[]>();
    for (const item of rules) {
      if (!item.active) continue;
      const key = idFor(item);
      result.set(key, [...(result.get(key) || []), item]);
    }
    return [...result.values()];
  }, [rules]);
  const percentTotal = useMemo(() => {
    try {
      return form.splits.reduce((sum, split) => sum.plus(new Decimal(split.percent || 0)), new Decimal(0));
    } catch {
      return new Decimal(-1);
    }
  }, [form.splits]);
  const valid =
    form.splits.every(
      (s) =>
        s.costCenterId &&
        /^(?:0|[1-9]\d{0,2})(?:\.\d{1,4})?$/.test(s.percent) &&
        new Decimal(s.percent).gt(0) &&
        centers.some((c) => c.active && String(c.id) === s.costCenterId)
    ) &&
    new Set(form.splits.map((s) => s.costCenterId)).size === form.splits.length &&
    percentTotal.gte(0) &&
    percentTotal.lte(100) &&
    (form.sourceKind === "FACTORY_DAYBOOK" ? isFactory && !!form.factoryTxType : !!form.ledgerAccountId) &&
    form.reason.trim().length >= 3;
  function editRule(rows: Rule[]) {
    const first = rows[0];
    setEditing(true);
    setForm({
      sourceKind: first.sourceKind,
      ledgerAccountId: String(first.ledgerAccountId ?? ""),
      sourceModule: first.sourceModule || "all",
      factoryTxType: first.factoryTxType || "EXPENSE",
      reason: "Update automatic cost center mapping",
      splits: rows.map((r) => ({ costCenterId: String(r.costCenterId), percent: r.percent })),
    });
    setOpen(true);
  }
  function createRule() {
    setEditing(false);
    setForm(initialForm());
    setOpen(true);
  }
  function editSplit(index: number, patch: Partial<DraftSplit>) {
    setForm((old) => ({ ...old, splits: old.splits.map((v, i) => (i === index ? { ...v, ...patch } : v)) }));
  }
  const save = useSaveAction({
    mutationFn: () =>
      writeCostCenterApi("PUT", baseUrl + "/automation/rules", {
        sourceKind: form.sourceKind,
        ledgerAccountId: form.sourceKind === "VOUCHER_ENTRY" ? Number(form.ledgerAccountId) : null,
        sourceModule: form.sourceKind === "VOUCHER_ENTRY" && form.sourceModule !== "all" ? form.sourceModule : null,
        factoryTxType: form.sourceKind === "FACTORY_DAYBOOK" ? form.factoryTxType : null,
        splits: form.splits.map((s) => ({
          costCenterId: Number(s.costCenterId),
          percent: new Decimal(s.percent).toFixed(4),
        })),
        reason: form.reason.trim(),
      }),
    invalidate: [[baseUrl, companyId, "automation"]],
    waitForRefresh: true,
    success: { title: t("financial.automaticRuleSaved"), description: t("financial.onlyFutureEligible") },
    onSaved: () => setOpen(false),
    errorTitle: t("financial.couldNotSaveRule"),
    errorText: (e) => requestError(e),
  });
  const remove = useSaveAction({
    mutationFn: (rows: Rule[]) => {
      const first = rows[0];
      return writeCostCenterApi("PUT", baseUrl + "/automation/rules", {
        sourceKind: first.sourceKind,
        ledgerAccountId: first.ledgerAccountId,
        sourceModule: first.sourceModule,
        factoryTxType: first.factoryTxType,
        splits: [],
        reason: "Disable automatic mapping",
      });
    },
    invalidate: [[baseUrl, companyId, "automation"]],
    waitForRefresh: true,
    success: { title: t("financial.ruleDisabled"), description: t("financial.existingAllocation") },
    errorTitle: t("financial.couldNotDisableRule"),
    errorText: (e) => requestError(e),
  });
  const renderCostCenterAutomationRuleRow = () => (
    <CardContent className="space-y-2">
      {(failureData?.failures?.length || 0) > 0 && (
        <div className="rounded-md border border-destructive/30 p-3 space-y-2" role="status">
          <p className="text-sm font-semibold">{t("financial.automaticAllocationAttention")}</p>
          <p className="text-xs text-muted-foreground">{t("financial.accountingPostings")}</p>
          {failureData?.failures.slice(0, 5).map((item) => (
            <p className="text-xs" key={item.id}>
              {item.sourceKind === "VOUCHER_ENTRY" ? t("financial.voucherEntry") : t("financial.factoryDaybookEntry")} #
              {item.sourceId}: {item.message}
            </p>
          ))}
        </div>
      )}
      {rulesLoading && <p className="text-sm text-muted-foreground">{t("financial.loadingAutomatic")}</p>}
      {isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {requestError(error)}
        </ErrorText>
      )}
      {!rulesLoading && !isError && !grouped.length && (
        <p className="text-sm text-muted-foreground">{t("financial.noAutomaticRules")}</p>
      )}
      {grouped.map((rows) => {
        const first = rows[0];
        return (
          <CostCenterAutomationRuleRow
            key={idFor(first)}
            first={first}
            rows={rows}
            canWrite={canWrite}
            editRule={editRule}
            remove={remove}
          />
        );
      })}
    </CardContent>
  );
  return (
    <Card data-testid="cost-center-automation-rules">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Zap className="h-4 w-4" /> {t("financial.automaticExpense")}
          </CardTitle>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={createRule}>
              <Plus className="h-4 w-4 me-1" /> {t("financial.addRule")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("financial.optMappingsNewPosted")}</p>
      </CardHeader>
      {renderCostCenterAutomationRuleRow()}
      <CostCenterAutomationRuleDialog
        open={open}
        setOpen={setOpen}
        editing={editing}
        isFactory={isFactory}
        ruleForm={ruleForm}
        form={form}
        setForm={setForm}
        accountData={accountData}
        accountsLoading={accountsLoading}
        editSplit={editSplit}
        centers={centers}
        percentTotal={percentTotal}
        valid={valid}
        save={save}
      />
    </Card>
  );
}
