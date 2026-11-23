/**
 * Phase 5 opt-in mapping editor, used by both ERP and Factory Cost Centers.
 * Rules apply only to newly posted eligible expenses. Source amounts are never
 * changed and unallocated portions remain visible.
 */
import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Zap } from "lucide-react";
import { readCostCenterApi, writeCostCenterApi, type CostCenter } from "@/api/costCentersApi";
import { CostCenterAutomationRulesSection1, type Rule } from "./CostCenterAutomationRulesSection1";
import {
  CostCenterAutomationRulesSection2,
  initialForm,
  type DraftSplit,
  type FormState,
  type Account,
} from "./CostCenterAutomationRulesSection2";

function idFor(rule: Rule): string {
  return [rule.sourceKind, rule.ledgerAccountId ?? "", rule.sourceModule ?? "", rule.factoryTxType ?? ""].join("|");
}
function requestError(error: unknown) {
  return error instanceof Error ? error.message : "Could not save automatic allocation rule";
}

export function CostCenterAutomationRules({ baseUrl, centers }: { baseUrl: string; centers: CostCenter[] }) {
  const { selectedCompany } = useCompany();
  const isFactory = useAppMode() === "factory";
  const { toast } = useToast();
  const companyId = selectedCompany?.id;
  const canWrite = ["Admin", "Owner", "Developer"].includes(selectedCompany?.role || "");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FormState>(initialForm);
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
    failures: Array<{
      id: number;
      sourceKind: string;
      sourceId: number;
      message: string;
      failureCount: number;
      lastSeen: string;
    }>;
  }>({
    queryKey: [baseUrl, companyId, "automation", "failures"],
    queryFn: () =>
      readCostCenterApi<{
        failures: Array<{
          id: number;
          sourceKind: string;
          sourceId: number;
          message: string;
          failureCount: number;
          lastSeen: string;
        }>;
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
  const save = useMutation({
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
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [baseUrl, companyId, "automation"] });
      setOpen(false);
      toast({
        title: "Automatic rule saved",
        description: "Only future eligible posted expense entries use this mapping.",
      });
    },
    onError: (e) => toast({ title: "Could not save rule", description: requestError(e), variant: "destructive" }),
  });
  const remove = useMutation({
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
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [baseUrl, companyId, "automation"] });
      toast({ title: "Rule disabled", description: "Existing allocation snapshots were preserved." });
    },
    onError: (e) => toast({ title: "Could not disable rule", description: requestError(e), variant: "destructive" }),
  });
  return (
    <Card data-testid="cost-center-automation-rules">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Zap className="h-4 w-4" /> Automatic Expense Allocation
          </CardTitle>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={createRule}>
              <Plus className="h-4 w-4 mr-1" /> Add Rule
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Opt-in mappings for new posted expense debits only. Payroll, utilities, maintenance, transport, and loading
          costs can be mapped to centers when an eligible expense ledger account is posted. Inventory, payments,
          non-finalized containers, stock transfers, and mix movements do not become new expenses. Manual allocation
          changes always take priority.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {(failureData?.failures?.length || 0) > 0 && (
          <div className="rounded-md border border-destructive/30 p-3 space-y-2" role="status">
            <p className="text-sm font-semibold">Automatic allocation attention required</p>
            <p className="text-xs text-muted-foreground">
              Accounting postings were preserved, but these analytical assignments could not be completed. An authorized
              user can inspect the original source and assign its cost center manually.
            </p>
            {failureData?.failures.slice(0, 5).map((item) => (
              <p className="text-xs" key={item.id}>
                {item.sourceKind === "VOUCHER_ENTRY" ? "Voucher entry" : "Factory Daybook entry"} #{item.sourceId}:{" "}
                {item.message}
              </p>
            ))}
          </div>
        )}

        {rulesLoading && <p className="text-sm text-muted-foreground">Loading automatic rules…</p>}
        {isError && (
          <p role="alert" className="text-sm text-destructive">
            {requestError(error)}
          </p>
        )}
        {!rulesLoading && !isError && !grouped.length && (
          <p className="text-sm text-muted-foreground">
            No automatic rules configured. Existing and future expenses remain Unallocated unless assigned manually or
            matched by a new rule.
          </p>
        )}
        {grouped.map((rows) => {
          const first = rows[0];
          return (
            <CostCenterAutomationRulesSection1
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
      <CostCenterAutomationRulesSection2
        open={open}
        setOpen={setOpen}
        editing={editing}
        isFactory={isFactory}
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
