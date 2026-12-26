// Extracted from ./useSuppliersState.tsx
import { Skeleton } from "@/components/ui/skeleton";
import { Container, DollarSign, Users } from "lucide-react";
import type { SupplierWithStats } from "./supplierDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

export function SuppliersSummaryStats({
  isLoading,
  activeSuppliers,
  totalContainers,
  formatAmount,
  totalBalance,
}: {
  isLoading: boolean;
  activeSuppliers: SupplierWithStats[];
  totalContainers: number;
  formatAmount: (amount: number | string | null | undefined) => string;
  totalBalance: number;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {isLoading ? (
        [1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)
      ) : (
        <>
          <div className="rounded-xl border bg-card p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-blue-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("suppliers.activeSuppliers")}</p>
              <p className="text-2xl font-bold leading-tight" data-testid="text-active-suppliers">
                {activeSuppliers.length}
              </p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-violet-500/10 flex items-center justify-center shrink-0">
              <Container className="w-5 h-5 text-violet-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("suppliers.totalContainers")}</p>
              <p className="text-2xl font-bold leading-tight" data-testid="text-total-containers">
                {totalContainers}
              </p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-warning-soft flex items-center justify-center shrink-0">
              <DollarSign className="w-5 h-5 text-warning-soft-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("suppliers.totalOutstanding")}</p>
              <p className="text-xl font-bold leading-tight font-mono" data-testid="text-total-balance">
                {formatAmount(totalBalance)}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
