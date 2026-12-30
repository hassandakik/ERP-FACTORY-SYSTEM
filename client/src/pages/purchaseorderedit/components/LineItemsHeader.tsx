import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Search } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
export function LineItemsHeader({
  showAdd,
  onAdd,
  count,
  filter,
  onFilter,
}: {
  showAdd: boolean;
  onAdd: () => void;
  count: number;
  filter: string;
  onFilter: (value: string) => void;
}) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="flex flex-wrap gap-3 items-center justify-between p-3 border-b">
      <h2 className="font-semibold text-base">
        {t("purchaseorderedit.lineItems")} ({count})
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute start-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(event) => onFilter(event.target.value)}
            placeholder={t("purchaseorderedit.searchItems")}
            aria-label={t("purchaseorderedit.searchItems")}
            className="ps-9 w-full sm:w-64"
          />
        </div>
        {showAdd && (
          <Button size="sm" variant="outline" onClick={onAdd} data-testid="button-add-item">
            <Plus className="h-4 w-4 me-1" />
            {t("purchaseorderedit.addItem")}
          </Button>
        )}
      </div>
    </div>
  );
}
