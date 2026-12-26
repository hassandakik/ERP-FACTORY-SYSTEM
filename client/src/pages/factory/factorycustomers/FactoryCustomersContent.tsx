import type { Customer } from "@/pages/factory/factorycustomers/types";
// Extracted from ./FactoryCustomers.tsx
import { Users, Wallet, Scale } from "lucide-react";
import { useFactoryCustomersState } from "./useFactoryCustomersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryCustomersContent({
  customers,
  formatCashAmount,
  netBalance,
  totalCredit,
  totalDebit,
}: Pick<
  ReturnType<typeof useFactoryCustomersState>,
  "customers" | "formatCashAmount" | "netBalance" | "totalCredit" | "totalDebit"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="customer-balance-summary">
      <div className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-3 shadow-sm sm:p-4 dark:border-blue-400/30 dark:bg-blue-500/10">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-blue-500/15 p-2.5 text-blue-600 dark:text-blue-400">
            <Users className="h-5 w-5" />
          </span>
          <TotalCustomersSection customers={customers} />
        </div>
      </div>
      <div className="rounded-2xl border border-success-soft-border bg-success-soft p-3 shadow-sm sm:p-4">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-success-soft p-2.5 text-success-soft-foreground">
            <Wallet className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.totalDebit")}</p>
            <p
              className="mt-1 break-all text-base font-bold tabular-nums text-success-soft-foreground sm:text-xl"
              data-testid="metric-customers-debit"
            >
              {formatCashAmount(totalDebit)}
            </p>
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-destructive-soft-border bg-destructive-soft p-3 shadow-sm sm:p-4">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-destructive-soft p-2.5 text-destructive-soft-foreground">
            <Wallet className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.totalCredit")}</p>
            <p
              className="mt-1 break-all text-base font-bold tabular-nums text-destructive-soft-foreground sm:text-xl"
              data-testid="metric-customers-credit"
            >
              {formatCashAmount(totalCredit)}
            </p>
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-3 shadow-sm sm:p-4 dark:border-violet-400/30 dark:bg-violet-500/10">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-violet-500/15 p-2.5 text-violet-600 dark:text-violet-400">
            <Scale className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.netBalance")}</p>
            <p
              className={`mt-1 break-all text-base font-bold tabular-nums sm:text-xl ${netBalance < -0.001 ? "text-destructive-soft-foreground" : netBalance > 0.001 ? "text-success-soft-foreground" : "text-foreground"}`}
              data-testid="metric-customers-net"
            >
              {netBalance < -0.001 ? "−" : ""}
              {formatCashAmount(Math.abs(netBalance))}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function TotalCustomersSection({ customers }: { customers: Customer[] }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{t("factory-sales.totalCustomers2")}</p>
      <p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl" data-testid="metric-customers-total">
        {customers.length}
      </p>
    </div>
  );
}
