import { Badge } from "@/components/ui/badge";
import { History } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function DeletedCustomersHeading({ deletedCustomers }: { deletedCustomers: unknown[] }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
      <History className="h-4 w-4 text-muted-foreground" />
      <span className="text-sm font-semibold">{t("factory-sales.deletedCustomers")}</span>
      {deletedCustomers.length > 0 && (
        <Badge variant="secondary" className="no-default-hover-elevate no-default-active-elevate text-xs">
          {deletedCustomers.length}
        </Badge>
      )}
    </div>
  );
}
