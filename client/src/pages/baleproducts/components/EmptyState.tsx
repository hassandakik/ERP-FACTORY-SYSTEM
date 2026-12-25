/**
 * EmptyState — extracted sub-component.
 *
 * Extracted from BaleProducts.tsx during the Phase 4 god-file split.
 */
import { Plus, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState as PageEmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

export function EmptyState({ onCreateClick }: { onCreateClick?: () => void }) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <PageEmptyState
      icon={Package}
      title={t("baleproducts.noProductsFound")}
      description={t("baleproducts.createFirstProduct")}
      action={
        onCreateClick ? (
          <Button className="mt-2" onClick={onCreateClick}>
            <Plus className="h-4 w-4 me-2" />
            {t("baleproducts.createProduct")}
          </Button>
        ) : undefined
      }
    />
  );
}
