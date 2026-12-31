import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PopoverTrigger } from "@/components/ui/popover";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

export function ColumnsMenuTrigger({ hiddenColumns }: { hiddenColumns: ReadonlySet<string> }) {
  const { t, tNode } = useModuleTranslation(salesReportCatalog);
  return (
    <PopoverTrigger asChild>
      <Button variant="outline" size="sm" data-testid="button-toggle-columns">
        <SlidersHorizontal className="h-3.5 w-3.5 me-1" />
        {t("sales-report.columns")}
        {hiddenColumns.size > 0 && (
          <span className="ms-1 text-xs text-muted-foreground">
            {tNode("sales-report.hidden", { size: hiddenColumns.size })}
          </span>
        )}
      </Button>
    </PopoverTrigger>
  );
}
