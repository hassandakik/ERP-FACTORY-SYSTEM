import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export type DocsFilter = "all" | "has" | "missing";

function isDocsFilter(value: string): value is DocsFilter {
  return value === "all" || value === "has" || value === "missing";
}

interface FilterPanelProps {
  filterDocs: DocsFilter;
  setFilterDocs: (value: DocsFilter) => void;
  filterStatus: string;
  setFilterStatus: (value: string) => void;
}

/**
 * Documents/status filter row for the shipping containers page. Extracted from
 * FactoryShippingContainers.tsx so that page stays below the repository line cap.
 */
export function FilterPanel({ filterDocs, setFilterDocs, filterStatus, setFilterStatus }: FilterPanelProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap gap-3 items-center rounded-xl border border-border bg-muted p-3">
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{t("factory-loading.documents2")}</p>
        <Select
          value={filterDocs}
          onValueChange={(value) => {
            if (isDocsFilter(value)) setFilterDocs(value);
          }}
        >
          <SelectTrigger
            className="h-8 text-xs w-36"
            aria-label={t("factory-loading.documents2")}
            data-testid="select-filter-docs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-loading.all2")}</SelectItem>
            <SelectItem value="has">{t("factory-loading.hasDocuments")}</SelectItem>
            <SelectItem value="missing">{t("factory-loading.missingDocuments")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{t("factory-loading.status")}</p>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger
            className="h-8 text-xs w-44"
            aria-label={t("factory-loading.status")}
            data-testid="select-filter-status"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-loading.allStatuses")}</SelectItem>
            <SelectItem value="LOADING">{t("factory-loading.loading2")}</SelectItem>
            <SelectItem value="VERIFIED">{t("factory-loading.verified")}</SelectItem>
            <SelectItem value="FINALIZED">{t("factory-loading.finalized")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-end">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-xs"
          onClick={() => {
            setFilterDocs("all");
            setFilterStatus("all");
          }}
          data-testid="button-clear-filters"
        >
          {t("factory-loading.clearAll")}
        </Button>
      </div>
    </div>
  );
}
