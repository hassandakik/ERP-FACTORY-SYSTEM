// Extracted from ./DetailsCustomNetPositionView.tsx
import { Eye, EyeOff } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export interface PayrollEmployee {
  id: number;
  name: string;
  code: string;
  balance: number;
}

export function CustomNetPositionPayrollBreakdown({
  payrollEmployees,
  hiddenKeys,
  toggleKey,
  formatAmount,
}: {
  payrollEmployees: PayrollEmployee[];
  hiddenKeys: Set<string>;
  toggleKey: (key: string) => void;
  formatAmount: (n: number) => string;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <>
      <div className="flex items-center justify-between px-3 py-2 text-sm">
        <span className="font-medium text-foreground">{t("factory-books.payrollPayable")}</span>
      </div>
      {payrollEmployees.map((emp) => {
        const key = `payroll:${emp.id}`;
        const hidden = hiddenKeys.has(key);
        return (
          <button
            key={key}
            type="button"
            onClick={() => toggleKey(key)}
            data-testid={`button-toggle-${key}`}
            className={`w-full flex items-center justify-between ps-6 pe-3 py-2 rounded-md text-sm hover-elevate transition-opacity ${hidden ? "opacity-40" : ""}`}
          >
            <div className="flex items-center gap-2">
              {hidden ? (
                <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-destructive-soft-foreground shrink-0" />
              )}
              <span className={hidden ? "text-muted-foreground line-through" : "text-foreground"}>{emp.name}</span>
            </div>
            <span
              className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${hidden ? "text-muted-foreground" : "text-destructive-soft-foreground"}`}
            >
              {formatAmount(emp.balance)}
            </span>
          </button>
        );
      })}
    </>
  );
}
