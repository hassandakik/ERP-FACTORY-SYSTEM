// Extracted from ./CostCenterAutomationRules.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import Decimal from "decimal.js";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Plus, Trash2 } from "lucide-react";
import { type CostCenter } from "@/api/costCentersApi";
import type { UseFormReturn } from "react-hook-form";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { SaveActionResult } from "@/hooks/use-save-action";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export type Account = { id: number; code: string; name: string; accountType: string };

export type DraftSplit = { costCenterId: string; percent: string };

export type FormState = {
  sourceKind: "VOUCHER_ENTRY" | "FACTORY_DAYBOOK";
  ledgerAccountId: string;
  sourceModule: string;
  factoryTxType: string;
  reason: string;
  splits: DraftSplit[];
};

export const initialForm = (): FormState => ({
  sourceKind: "VOUCHER_ENTRY",
  ledgerAccountId: "",
  sourceModule: "all",
  factoryTxType: "EXPENSE",
  reason: "Update automatic cost center mapping",
  splits: [{ costCenterId: "", percent: "100" }],
});

const factoryTypes = ["EXPENSE", "OPERATING_EXPENSE", "FACTORY_EXPENSE"] as const;

export function CostCenterAutomationRuleDialog({
  open,
  setOpen,
  editing,
  isFactory,
  ruleForm,
  form,
  setForm,
  accountData,
  accountsLoading,
  editSplit,
  centers,
  percentTotal,
  valid,
  save,
}: {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  editing: boolean;
  isFactory: boolean;
  ruleForm: UseFormReturn<{ rule: FormState }>;
  form: FormState;
  setForm: Dispatch<SetStateAction<FormState>>;
  accountData: { accounts: Account[] } | undefined;
  accountsLoading: boolean;
  editSplit: (index: number, patch: Partial<DraftSplit>) => void;
  centers: CostCenter[];
  percentTotal: Decimal;
  valid: boolean;
  save: SaveActionResult<unknown>;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(financialCatalog);
  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      title={mtNode("financial.automaticAllocation", {
        value: editing ? mt("financial.edit") : mt("financial.new"),
      })}
      description={mt("financial.configuredRule")}
      contentClassName="sm:max-w-2xl max-h-[90dvh] overflow-y-auto"
      bodyClassName="gap-3"
      form={ruleForm}
      resetValues={() => ruleForm.getValues()}
      onSubmit={() => save.mutateAsync()}
      otherErrors="caller"
      submitKey="none"
      pending={save.isPending}
      submit={{ disabled: !valid, label: mt("financial.saveAutomaticRule"), pendingLabel: mt("financial.saving") }}
      cancel={{ label: mt("financial.cancel") }}
    >
      {isFactory && <RuleSourceSelect editing={editing} form={form} setForm={setForm} />}
      {form.sourceKind === "VOUCHER_ENTRY" ? (
        <>
          <div className="space-y-1">
            <Label>{mt("financial.expenseLedgerAccount")}</Label>
            <UnifiedAccountPicker
              options={(accountData?.accounts || []).map((a) => ({ value: String(a.id), name: a.name }))}
              value={form.ledgerAccountId}
              onChange={(v) => setForm((p) => ({ ...p, ledgerAccountId: v }))}
              placeholder={mt("financial.chooseExpenseAccount")}
              disabled={editing || accountsLoading}
            />
          </div>
          <div className="space-y-1">
            <Label>{mt("financial.sourceModule")}</Label>
            <Select
              value={form.sourceModule}
              disabled={editing}
              onValueChange={(v) => setForm((p) => ({ ...p, sourceModule: v }))}
            >
              <SelectTrigger aria-label={mt("financial.sourceModule")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{mt("financial.anySourceFallback")}</SelectItem>
                <SelectItem value="ERP">{mt("financial.erpOnly")}</SelectItem>
                <SelectItem value="FACTORY">{mt("financial.factoryOnly")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      ) : (
        <div className="space-y-1">
          <Label>{mt("financial.standaloneDaybook")}</Label>
          <Select
            value={form.factoryTxType}
            disabled={editing}
            onValueChange={(v) => setForm((p) => ({ ...p, factoryTxType: v }))}
          >
            <SelectTrigger aria-label={mt("financial.standaloneDaybook")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {factoryTypes.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-2">
        <Label>{mt("financial.assignCostCenters")}</Label>
        {form.splits.map((split, index) => (
          <div key={index} className="flex flex-col sm:flex-row gap-2 items-end rounded-md border p-2">
            <div className="w-full flex-1">
              <Label className="text-xs">{mt("financial.costCenter")}</Label>
              <Select value={split.costCenterId} onValueChange={(v) => editSplit(index, { costCenterId: v })}>
                <SelectTrigger aria-label={mt("financial.costCenter")}>
                  <SelectValue placeholder={mt("financial.selectCenter")} />
                </SelectTrigger>
                <SelectContent>
                  {centers
                    .filter((c) => c.active)
                    .map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.code} — {c.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <label className="w-full sm:w-28">
              <span className="text-sm font-medium leading-none">{mt("financial.percent")}</span>
              <Input
                inputMode="decimal"
                value={split.percent}
                onChange={(e) => editSplit(index, { percent: e.target.value })}
              />
            </label>
            <Button
              type="button"
              title={mt("financial.removeSplit")}
              size="icon"
              variant="ghost"
              onClick={() => setForm((p) => ({ ...p, splits: p.splits.filter((_, i) => i !== index) }))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setForm((p) => ({ ...p, splits: [...p.splits, { costCenterId: "", percent: "" }] }))}
          >
            <Plus className="h-4 w-4 me-1" /> {mt("financial.addSplit")}
          </Button>
          <AllocatedUnallocatedSection percentTotal={percentTotal} />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="cost-center-rule-reason">{mt("financial.changeReason")}</Label>
        <Input
          id="cost-center-rule-reason"
          maxLength={500}
          value={form.reason}
          onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
        />
      </div>
    </FormDialog>
  );
}

function AllocatedUnallocatedSection({ percentTotal }: { percentTotal: Decimal }) {
  const { tNode } = useModuleTranslation(financialCatalog);
  return (
    <span className={"text-sm " + (percentTotal.gt(100) ? "text-destructive" : "text-muted-foreground")}>
      {tNode("financial.allocatedUnallocated", {
        percentTotal: percentTotal.toFixed(4),
        value: percentTotal.gte(0) ? Decimal.max(new Decimal(0), new Decimal(100).minus(percentTotal)).toFixed(4) : "—",
      })}
    </span>
  );
}

/** Where the expense comes from; picking another source starts the rule again. */
function RuleSourceSelect({
  editing,
  form,
  setForm,
}: {
  editing: boolean;
  form: FormState;
  setForm: Dispatch<SetStateAction<FormState>>;
}) {
  const { t: mt } = useModuleTranslation(financialCatalog);
  return (
    <div className="space-y-1">
      <Label>{mt("financial.source")}</Label>
      <Select
        value={form.sourceKind}
        disabled={editing}
        onValueChange={(v) => setForm({ ...initialForm(), sourceKind: v as FormState["sourceKind"] })}
      >
        <SelectTrigger aria-label={mt("financial.source")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="VOUCHER_ENTRY">{mt("financial.postedExpenseLedger")}</SelectItem>
          <SelectItem value="FACTORY_DAYBOOK">{mt("financial.standaloneFactory")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
