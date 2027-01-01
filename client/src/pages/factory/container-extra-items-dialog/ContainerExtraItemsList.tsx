// The extra items already added to a loading (./ContainerExtraItemsDialog.tsx).
import { Trash2 } from "lucide-react";
import { confirmDestructive } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { formatUsd } from "@/lib/moneyDisplay";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import type { ExtraItem } from "./ContainerExtraItemsArticleSearch";

export function ContainerExtraItemsList({
  extras,
  removePending,
  onEdit,
  onRemove,
}: {
  extras: ExtraItem[];
  removePending: boolean;
  onEdit: (item: ExtraItem) => void;
  onRemove: (articleCode: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">
        {tNode("factory-containers.itemsAddedToThis", { count: extras.length })}
      </h3>
      {extras.map((item) => (
        <div key={item.articleCode} className="flex items-center gap-3 rounded-lg border p-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {item.articleCode} — {item.productName}
            </p>
            <p className="text-xs text-muted-foreground">
              {tNode("factory-containers.bales", {
                expectedQty: item.expectedQty,
                value:
                  Number(item.pricePerBale) > 0
                    ? t("factory-containers.bale2", {
                        pricePerBale: String(formatUsd(Number(item.pricePerBale), 2)),
                      })
                    : t("factory-containers.unpricedEditToSet"),
              })}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(item)}>
            {t("factory-containers.edit")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("factory-containers.remove2", { articleCode: String(item.articleCode) })}
            disabled={removePending}
            onClick={voidAsync(async () => {
              if (await confirmDestructive(t("factory-containers.remove"))) onRemove(item.articleCode);
            })}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {!extras.length && <p className="text-sm text-muted-foreground">{t("factory-containers.noExtraItemsAdded")}</p>}
    </div>
  );
}
