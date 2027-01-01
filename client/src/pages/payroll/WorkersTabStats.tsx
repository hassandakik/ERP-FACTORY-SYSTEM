// Extracted from ./WorkersTab.tsx
import { Card } from "@/components/ui/card";
import { Banknote, CheckCheck, Users, WalletCards } from "lucide-react";
import type { Employee } from "@shared/schema";
import type { WorkerGroup } from "./payrollTypes";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

interface WorkersTabStatsProps {
  workersOnly: Employee[];
  activeWorkers: number;
  workerGroupsOnly: WorkerGroup[];
  selectedPayments: Employee[];
  totalAmount: number;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}

export function WorkersTabStats({
  workersOnly,
  activeWorkers,
  workerGroupsOnly,
  selectedPayments,
  totalAmount,
  formatAmount,
}: WorkersTabStatsProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="border-border/70 bg-card/70 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("payroll.totalWorkers")}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">{workersOnly.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Users className="h-5 w-5" />
          </div>
        </div>
      </Card>

      <Card className="border-border/70 bg-card/70 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("payroll.activeWorkers")}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">{activeWorkers}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-soft text-success-soft-foreground">
            <CheckCheck className="h-5 w-5" />
          </div>
        </div>
      </Card>

      <Card className="border-border/70 bg-card/70 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("payroll.workerGroups")}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">{workerGroupsOnly.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand-soft-foreground">
            <WalletCards className="h-5 w-5" />
          </div>
        </div>
      </Card>

      <Card className="border-border/70 bg-card/70 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("payroll.selectedToPay")}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">{selectedPayments.length}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{formatAmount(totalAmount)}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground">
            <Banknote className="h-5 w-5" />
          </div>
        </div>
      </Card>
    </div>
  );
}
