import { AlertCircle, ChevronDown, Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";
import { StatCard } from "@/components/StatCard";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LocationWhatsappScheduleDialog } from "./LocationWhatsappScheduleDialog";
import { LocationWhatsappDeliveryHistoryDialog } from "./LocationWhatsappDeliveryHistoryDialog";
import { useLocationInventoryHeaderState, type LocationInventoryHeaderProps } from "./useLocationInventoryHeaderState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function LocationInventoryHeader({
  posUser,
  showNegativeStock,
  setShowNegativeStock,
  landing = false,
  locationsCount = null,
  negativeCount = null,
  linkedGroupsCount = null,
  activeReportsCount = null,
}: LocationInventoryHeaderProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const {
    selectedLocation,
    recordChanges,
    sendMode,
    companyId,
    canManageWhatsapp,
    canSendWithCost,
    whatsappReady,
    handleSendStock,
    whatsappButtonTitle,
    overviewStats,
  } = useLocationInventoryHeaderState({
    posUser,
    locationsCount,
    negativeCount,
    linkedGroupsCount,
    activeReportsCount,
  });

  const getRecordChangesAllowed = () =>
    recordChanges.allowed && (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            className="gap-2"
            disabled={!whatsappReady || sendMode !== null}
            title={whatsappButtonTitle}
            data-testid="button-send-location-stock-whatsapp"
          >
            {sendMode ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
            {sendMode ? t("location-inventory.sending") : t("location-inventory.sendStock")}
            {!sendMode && <ChevronDown className="h-3.5 w-3.5" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-64">
          <DropdownMenuItem
            onClick={voidAsync(() => handleSendStock(false))}
            disabled={sendMode !== null}
            data-testid="menu-send-stock-whatsapp-no-cost"
          >
            <MessageCircle className="h-4 w-4 me-2" />
            <div>
              <div className="font-medium">{t("location-inventory.sendWithoutCost")}</div>
              <div className="text-xs text-muted-foreground">{t("location-inventory.quantityOnlyGodownSummary")}</div>
            </div>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={voidAsync(() => handleSendStock(true))}
            disabled={sendMode !== null || !canSendWithCost}
            data-testid="menu-send-stock-whatsapp-with-cost"
          >
            <MessageCircle className="h-4 w-4 me-2" />
            <div>
              <div className="font-medium">{t("location-inventory.sendWithCost")}</div>
              <div className="text-xs text-muted-foreground">
                {canSendWithCost
                  ? t("location-inventory.includesAverageRateAnd")
                  : t("location-inventory.requiresCostPriceAnd")}
              </div>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  return (
    <div className="shrink-0 p-2 sm:px-6 sm:pt-5">
      <div className={QUIET_HEADER_CLASS}>
        <PageHeader
          title={t("location-inventory.locationInventory")}
          meta={
            <span className="min-w-0 truncate">
              {landing
                ? t("location-inventory.manageInventoryAcrossAll")
                : selectedLocation
                  ? t("location-inventory.manageInventoryFor", { name: selectedLocation.name })
                  : t("location-inventory.manageInventoryAcrossAll")}
            </span>
          }
        >
          {!posUser && (
            <>
              {canManageWhatsapp && !landing && selectedLocation && (
                <>
                  {getRecordChangesAllowed()}

                  <LocationWhatsappScheduleDialog
                    location={selectedLocation}
                    companyId={companyId}
                    canSendWithCost={canSendWithCost}
                  />

                  <LocationWhatsappDeliveryHistoryDialog
                    location={selectedLocation}
                    companyId={companyId}
                    canSendWithCost={canSendWithCost}
                  />
                </>
              )}

              {!landing && (
                <Button
                  variant={showNegativeStock ? "destructive" : "outline"}
                  className="gap-2"
                  onClick={() => setShowNegativeStock(!showNegativeStock)}
                  data-testid="button-negative-stock"
                >
                  <AlertCircle className="h-4 w-4" />
                  <span>{t("location-inventory.negativeStock")}</span>
                </Button>
              )}
            </>
          )}
        </PageHeader>
      </div>
      {landing && (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {overviewStats
            .filter((stat) => !posUser || stat.id !== "negative")
            .map((stat) => (
              <StatCard
                key={stat.id}
                filled
                compact
                title={stat.label}
                value={stat.value ?? "—"}
                icon={stat.icon}
                tone={stat.tone}
              />
            ))}
        </div>
      )}
    </div>
  );
}
