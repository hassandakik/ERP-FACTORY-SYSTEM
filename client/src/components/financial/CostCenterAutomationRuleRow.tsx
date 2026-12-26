// Extracted from ./CostCenterAutomationRules.tsx
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/ConfirmHost";
import type { UseMutationResult } from "@tanstack/react-query";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialText, financialCatalog } from "@/i18n/catalog/financial";

export type Rule = {
  id: number;
  sourceKind: "VOUCHER_ENTRY" | "FACTORY_DAYBOOK";
  ledgerAccountId: number | null;
  ledgerAccountName: string | null;
  ledgerAccountCode: string | null;
  sourceModule: string | null;
  factoryTxType: string | null;
  costCenterId: number;
  costCenterCode: string;
  costCenterName: string;
  percent: string;
  active: boolean;
};

export function CostCenterAutomationRuleRow({
  first,
  rows,
  canWrite,
  editRule,
  remove,
}: {
  first: Rule;
  rows: Rule[];
  canWrite: boolean;
  editRule: (rows: Rule[]) => void;
  remove: UseMutationResult<unknown, Error, Rule[], unknown>;
}) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-sm font-medium">
          {first.sourceKind === "VOUCHER_ENTRY"
            ? (first.ledgerAccountCode || "") + " — " + (first.ledgerAccountName || t("financial.expenseAccount"))
            : financialText("financial.standaloneFactoryFactorytxtype", { factoryTxType: first.factoryTxType })}
        </p>
        <div className="text-xs text-muted-foreground">
          {first.sourceKind === "VOUCHER_ENTRY"
            ? first.sourceModule || t("financial.anySourceModule")
            : t("financial.factoryDaybookOnly")}
        </div>
        <div className="flex gap-1 flex-wrap">
          {rows.map((rule) => (
            <Badge key={rule.id} variant="secondary">
              {rule.costCenterCode} {rule.percent}%
            </Badge>
          ))}
        </div>
      </div>
      {canWrite && (
        <div className="flex gap-1">
          <Button variant="outline" size="sm" onClick={() => editRule(rows)}>
            <Pencil className="h-3 w-3 me-1" /> {t("financial.edit")}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={t("financial.disableRule")}
            disabled={remove.isPending}
            onClick={voidAsync(async () => {
              const confirmed = await confirmAction({
                title: t("financial.disableThisMapping"),
                description: t("financial.itWillStopApplying"),
                confirmText: t("financial.disable"),
                tone: "warning",
              });
              if (confirmed) remove.mutate(rows);
            })}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
