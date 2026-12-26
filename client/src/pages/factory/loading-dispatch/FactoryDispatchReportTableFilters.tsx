import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryDispatchReportFilterStatus({
  shown,
  total,
  clear,
}: {
  shown: number;
  total: number;
  clear: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="dispatch-print-hide flex flex-wrap items-center gap-2 text-xs" role="status">
      <span>{tNode("factory-loading.showingOfPrintAnd", { shown, total })}</span>
      <Button variant="outline" size="sm" onClick={clear}>
        {t("factory-loading.clearColumnFilters")}
      </Button>
    </div>
  );
}

/** Full audit printout is independent of the on-screen column rules. */
export function FactoryDispatchReportPrintRows({ rows }: { rows: ReactNode }) {
  return <tbody className="dispatch-print-only">{rows}</tbody>;
}

export function FactoryDispatchReportColumnLabel({ control, label }: { control: ReactNode; label: string }) {
  return (
    <>
      <span className="dispatch-print-hide">{control}</span>
      <span className="dispatch-print-only">{label}</span>
    </>
  );
}
