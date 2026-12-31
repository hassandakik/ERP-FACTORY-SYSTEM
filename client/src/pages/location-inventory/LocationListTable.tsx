import { ChevronRight, Pencil } from "lucide-react";
import { StopRowActivation } from "@/components/StopRowActivation";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { WhatsappGroupButton } from "./WhatsappGroupButton";
import type { InventoryLocation } from "./locationInventoryTypes";

/** Opens a dialog about one location. */
export type LocationAction = (location: InventoryLocation, event?: { stopPropagation: () => void }) => void;

/** How many items are below zero in each location; undefined while that is not known. */
export type NegativeItemsByLocation = ReadonlyMap<number, number> | undefined;

interface LocationListProps {
  locations: InventoryLocation[];
  negativeItems: NegativeItemsByLocation;
  /** Managers see the stock and WhatsApp state of each location; POS users see only the names. */
  showStatus: boolean;
  onOpen: (location: InventoryLocation) => void;
  onRename?: LocationAction;
  onWhatsapp?: LocationAction;
}

export function LocationListTable(props: LocationListProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { locations, negativeItems, showStatus, onOpen } = props;
  return (
    <DataTable
      rows={locations}
      rowKey={({ id }) => id}
      rowProps={({ id }) => ({ "data-testid": `card-location-${id}` })}
      onRowClick={onOpen}
      className={BLUE_HEAD_CLASS}
      wrapperClassName="rounded-none border-0"
      cardsClassName="p-3"
      aria-label={t("location-inventory.locations")}
      columns={[
        {
          id: "name",
          header: t("location-inventory.location"),
          className: "text-sm font-semibold",
          value: ({ name }) => name,
        },
        showStatus && {
          id: "stock",
          header: t("location-inventory.stock"),
          cell: ({ id }) => <NegativeStock known={Boolean(negativeItems)} count={negativeItems?.get(id) ?? 0} />,
        },
        showStatus && {
          id: "whatsapp",
          header: t("location-inventory.whatsappGroup"),
          cell: (location) => (
            <OnOffBadge
              on={isLinked(location)}
              onText={t("location-inventory.linked")}
              offText={t("location-inventory.notLinked")}
            />
          ),
        },
        showStatus && {
          id: "report",
          header: t("location-inventory.stockReport"),
          cell: (location) => (
            <OnOffBadge
              on={isLinked(location) && Boolean(location.whatsappStockReportsEnabled)}
              onText={t("location-inventory.reportOn")}
              offText={t("location-inventory.reportOff")}
            />
          ),
        },
        {
          id: "actions",
          header: <span className="sr-only">{t("location-inventory.openInventory")}</span>,
          phone: "actions",
          cell: (location) => <LocationRowActions location={location} {...props} />,
        },
      ]}
    />
  );
}

const isLinked = (location: InventoryLocation) => Boolean(location.whatsappGroupChatId);

function LocationRowActions({
  location,
  onOpen,
  onRename,
  onWhatsapp,
}: Pick<LocationListProps, "onOpen" | "onRename" | "onWhatsapp"> & { location: InventoryLocation }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <StopRowActivation className="flex items-center justify-end gap-1">
      {onRename && (
        <Button
          variant="ghost"
          size="icon"
          onClick={(event) => onRename(location, event)}
          title={t("location-inventory.edit", { name: location.name })}
          aria-label={t("location-inventory.edit", { name: location.name })}
          data-testid={`button-rename-${location.id}`}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      )}
      {onWhatsapp && <WhatsappGroupButton loc={location} openWaGroupDialog={onWhatsapp} />}
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onOpen(location)}
        aria-label={t("location-inventory.openInventoryFor", { name: location.name })}
      >
        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
    </StopRowActivation>
  );
}

function NegativeStock({ known, count }: { known: boolean; count: number }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  if (count > 0) return <Badge variant="destructive">{tNode("location-inventory.negativeItems", { count })}</Badge>;
  return <span className="text-muted-foreground">{known ? t("location-inventory.noNegativeStock") : "—"}</span>;
}

function OnOffBadge({ on, onText, offText }: { on: boolean; onText: string; offText: string }) {
  return on ? <Badge variant="success">{onText}</Badge> : <span className="text-muted-foreground">{offText}</span>;
}
