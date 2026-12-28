import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
export function LineItemsHeader({ showAdd, onAdd }: { showAdd: boolean; onAdd: () => void }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="flex items-center justify-between">
      <Label>{t("purchaseorderedit.lineItems")}</Label>
      {showAdd && (
        <Button size="sm" variant="outline" onClick={onAdd} data-testid="button-add-item">
          <Plus className="h-4 w-4 me-1" />
          {t("purchaseorderedit.addItem")}
        </Button>
      )}
    </div>
  );
}
