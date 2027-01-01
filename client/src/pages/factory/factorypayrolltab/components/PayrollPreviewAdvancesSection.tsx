// Extracted from ./PayrollPreviewDialog.tsx
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { PreviewWorkerRow } from "@/pages/factory/factorypayrolltab/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PayrollPreviewAdvancesSection({
  payroll,
  r,
  isExpanded,
}: {
  payroll: { payroll: FactoryPayrollState }["payroll"];
  r: PreviewWorkerRow;
  isExpanded: boolean;
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="border-t bg-muted/30 px-3 py-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto py-0.5 px-1 gap-1"
          onClick={() =>
            payroll.setExpandedAdvanceWorkers((prev) => {
              const next = new Set(prev);
              if (next.has(r.id)) next.delete(r.id);
              else next.add(r.id);
              return next;
            })
          }
          data-testid={`button-expand-advances-${r.id}`}
        >
          {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />}
          {tNode("factory-payroll.outstandingAdvancesTotal", { count: r.pendingAdvances.length })}{" "}
          <ViewUsd value={r.totalAdvanceBalance} />
        </Button>
        <div className="flex items-center gap-2 ms-auto">
          <label htmlFor={`input-advance-deduct-${r.id}`} className="text-xs text-muted-foreground">
            {t("factory-payroll.deduct")}
          </label>
          <NumericInput
            id={`input-advance-deduct-${r.id}`}
            step="0.01"
            min="0"
            max={r.totalAdvanceBalance}
            value={payroll.advanceOverrides[r.id] ?? r.totalAdvanceBalance.toFixed(2)}
            onChange={(e) => payroll.setAdvanceOverrides((prev) => ({ ...prev, [r.id]: e.target.value }))}
            className="w-28 h-7 text-xs font-mono"
            data-testid={`input-advance-deduct-${r.id}`}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() =>
              payroll.setAdvanceOverrides((prev) => ({
                ...prev,
                [r.id]: r.totalAdvanceBalance.toFixed(2),
              }))
            }
            data-testid={`button-deduct-all-${r.id}`}
          >
            {t("factory-payroll.all")}
          </Button>
          <NoneButton payroll={payroll} r={r} />
        </div>
      </div>

      {/* Advance records breakdown */}
      {isExpanded && <AdvanceBreakdown r={r} />}
    </div>
  );
}

function NoneButton({ payroll, r }: { payroll: { payroll: FactoryPayrollState }["payroll"]; r: PreviewWorkerRow }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-7 text-xs"
      onClick={() => payroll.setAdvanceOverrides((prev) => ({ ...prev, [r.id]: "0" }))}
      data-testid={`button-deduct-none-${r.id}`}
    >
      {t("factory-payroll.none")}
    </Button>
  );
}

function AdvanceBreakdown({ r }: Pick<Parameters<typeof PayrollPreviewAdvancesSection>[0], "r">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="space-y-1 pt-1">
      {r.pendingAdvances.map((adv) => (
        <div key={adv.id} className="flex flex-wrap items-center gap-2 text-xs py-1 border-t border-border/50">
          <span className="font-mono text-muted-foreground">{adv.advanceDate}</span>
          <span className="text-muted-foreground">
            {t("factory-payroll.original")} <ViewUsdText className="font-mono" value={parseFloat(adv.amount)} />
          </span>
          <span>
            {t("factory-payroll.remaining")}{" "}
            <ViewUsdText className="font-mono font-medium" value={parseFloat(adv.remainingBalance)} />
          </span>
          {adv.notes && <span className="text-muted-foreground italic truncate max-w-[200px]">{adv.notes}</span>}
        </div>
      ))}
    </div>
  );
}
