// Extracted from ./CreateProformaV5Drawer.tsx
import { AlertTriangle, FilePlus2, Package, Boxes, Truck, Scale } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import type { ArticleRow } from "@/pages/factory/createproformav5drawer/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function CreateProformaV5DrawerHeader({
  visibleRows,
  totalQty,
  totalExpected,
  totalKg,
  warningCount,
}: {
  visibleRows: ArticleRow[];
  totalQty: number;
  totalExpected: number;
  totalKg: number;
  warningCount: number;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <section className="px-3 pb-3 pt-5 sm:px-5">
      <PageHeader
        title={t("factory-sales.createProforma")}
        subtitle={t("factory-sales.stockAllocation")}
        icon={<FilePlus2 className="h-5 w-5" />}
      />
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-5">
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-brand/25 bg-brand/[0.07] p-3.5 shadow-sm">
          <Package className="hidden h-9 w-9 shrink-0 rounded-lg bg-brand/15 p-2 text-brand-soft-foreground sm:block" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.totalProducts")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-brand-soft-foreground">
              {visibleRows.length.toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-success-soft-border bg-success/[0.07] p-3.5 shadow-sm">
          <Boxes className="hidden h-9 w-9 shrink-0 rounded-lg bg-success-soft p-2 text-success-soft-foreground sm:block" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.qtyContainer")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-success-soft-foreground">
              {totalQty.toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-warning-soft-border bg-warning/[0.07] p-3.5 shadow-sm">
          <Truck className="hidden h-9 w-9 shrink-0 rounded-lg bg-warning-soft p-2 text-warning-soft-foreground sm:block" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.expectedToLoad")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-warning-soft-foreground">
              {totalExpected.toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-brand/25 bg-brand/[0.07] p-3.5 shadow-sm">
          <Scale className="hidden h-9 w-9 shrink-0 rounded-lg bg-brand/15 p-2 text-brand-soft-foreground sm:block" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.totalKg2")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-brand-soft-foreground">
              {totalKg.toLocaleString()}
            </p>
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 flex min-w-0 items-center gap-3 rounded-xl border border-destructive-soft-border bg-destructive/[0.07] p-3.5 shadow-sm">
          <AlertTriangle className="hidden h-9 w-9 shrink-0 rounded-lg bg-destructive-soft p-2 text-destructive-soft-foreground sm:block" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("factory-sales.shortages")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-destructive-soft-foreground">
              {warningCount.toLocaleString()}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
