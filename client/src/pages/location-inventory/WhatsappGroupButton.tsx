import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import type { InventoryLocation } from "./locationInventoryTypes";

/** Links a location to its WhatsApp group; the colour says whether it is linked and reporting. */
export function WhatsappGroupButton({
  loc,
  openWaGroupDialog,
}: {
  loc: InventoryLocation;
  openWaGroupDialog: (loc: InventoryLocation, e?: { stopPropagation: () => void }) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <button
      type="button"
      className={cn(
        "rounded-lg p-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring hover:bg-muted",
        stockReportStatusClass(loc)
      )}
      onClick={(e) => {
        e.stopPropagation();
        openWaGroupDialog(loc, e);
      }}
      title={
        loc.whatsappGroupChatId && loc.whatsappStockReportsEnabled
          ? t("location-inventory.whatsappStockReportsEnabled", {
              value: loc.whatsappGroupName ? `: ${loc.whatsappGroupName}` : "",
            })
          : loc.whatsappGroupChatId
            ? t("location-inventory.whatsappGroupLinkedBut", {
                value: loc.whatsappGroupName ? `: ${loc.whatsappGroupName}` : "",
              })
            : t("location-inventory.linkWhatsappGroupFor")
      }
      aria-label={t("location-inventory.configureWhatsappStockReportsFor", {
        name: loc.name,
      })}
      data-testid={`button-wa-${loc.id}`}
    >
      <MessageCircle className="h-4 w-4" />
    </button>
  );
}

function stockReportStatusClass(loc: InventoryLocation) {
  return loc.whatsappGroupChatId && loc.whatsappStockReportsEnabled
    ? "text-success-soft-foreground"
    : loc.whatsappGroupChatId
      ? "text-warning-soft-foreground"
      : "text-muted-foreground";
}
