// Extracted from ./DeletedItemsCardSection.tsx
import type { DeletedItem } from "./useDeletedItemsStateModel";
import { format } from "date-fns";
import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Eye, Package, RotateCcw, Trash2 } from "lucide-react";
import { typeIcons, typeLabels, useDeletedItemsState } from "./useDeletedItemsState";
import { ViewUsd } from "@/components/ViewUsd";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { deletedItemsCatalog, deletedItemsText } from "@/i18n/catalog/deleted-items";

/** Name of a deleted record with what helps to recognise it. */
function DeletedItemName({ item }: { item: DeletedItem }) {
  return (
    <div className="flex flex-col">
      <span>{item.name}</span>
      {item.accountType && <span className="text-xs text-muted-foreground">{item.accountType}</span>}
      {item.type === "orphanedPosSale" && (
        <span className="text-xs text-muted-foreground">
          {item.locationName} | <ViewUsd value={item.amount ?? 0} precision={[0, 3]} />
        </span>
      )}
      {item.type === "voucher" && (
        <span className="text-xs text-muted-foreground">
          {item.voucherType} | <ViewUsd value={item.amount ?? 0} precision={[0, 3]} />
        </span>
      )}
    </div>
  );
}

export function DeletedItemsCardSectionContent(
  props: Pick<
    Pick<
      ReturnType<typeof useDeletedItemsState>,
      | "data"
      | "filterType"
      | "formatDisplayDate"
      | "handlePermanentDelete"
      | "handleRestore"
      | "itemKey"
      | "items"
      | "permanentDeleteMutation"
      | "restoreMutation"
      | "selectedItems"
      | "setDetailItem"
      | "setFilterType"
      | "setSelectedItems"
      | "setShowBulkDeleteDialog"
      | "toggleAll"
      | "toggleItem"
    >,
    | "formatDisplayDate"
    | "handlePermanentDelete"
    | "handleRestore"
    | "itemKey"
    | "items"
    | "permanentDeleteMutation"
    | "restoreMutation"
    | "selectedItems"
    | "setDetailItem"
    | "toggleAll"
    | "toggleItem"
  >
) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  const { formatDisplayDate, handlePermanentDelete, handleRestore, itemKey, items } = props;
  const { permanentDeleteMutation, restoreMutation, selectedItems, setDetailItem, toggleItem } = props;
  return (
    <>
      <div className="hidden md:block phone-land:hidden">
        <DataTable
          columns={deletedItemColumns(props)}
          rows={items}
          rowKey={(item) => `${item.type}-${item.id}`}
          rowProps={(item) => ({
            "data-testid": `row-deleted-${item.type}-${item.id}`,
            className: "hover-elevate",
          })}
          onRowClick={setDetailItem}
          mobileLayout="scroll"
          emptyMessage=""
        />
      </div>
      <div className="md:hidden phone-land:block space-y-3">
        {items.map((item) => {
          const IconComponent = typeIcons[item.type] || Package;
          return (
            <Card
              key={`${item.type}-${item.id}`}
              className="p-4 cursor-pointer hover-elevate"
              onClick={() => setDetailItem(item)}
              data-testid={`card-deleted-${item.type}-${item.id}`}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <StopRowActivation>
                    <SelectItemBox {...{ item, itemKey, selectedItems, toggleItem }} kind="card" />
                  </StopRowActivation>
                  <IconComponent className="h-4 w-4 text-muted-foreground" />
                  <Badge variant="outline">{typeLabels[item.type] || item.type}</Badge>
                </div>
                <span className="font-mono text-xs text-muted-foreground">{item.code || "-"}</span>
              </div>
              <p className="font-medium text-sm">{item.name}</p>
              {item.accountType && <p className="text-xs text-muted-foreground">{item.accountType}</p>}
              <p className="text-xs text-muted-foreground mt-1">
                {item.deletedAt
                  ? `${formatDisplayDate(item.deletedAt)} ${format(new Date(item.deletedAt), "h:mm a")}`
                  : "-"}
              </p>
              <div className="flex flex-wrap gap-2 mt-3">
                {item.type !== "orphanedPosSale" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRestore(item);
                    }}
                    disabled={restoreMutation.isPending || permanentDeleteMutation.isPending}
                  >
                    <RotateCcw className="h-4 w-4 me-1" />
                    {t("deleted-items.restore")}
                  </Button>
                )}
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePermanentDelete(item);
                  }}
                  disabled={restoreMutation.isPending || permanentDeleteMutation.isPending}
                >
                  <Trash2 className="h-4 w-4 me-1" />
                  {t("deleted-items.delete")}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

type CardProps = Parameters<typeof DeletedItemsCardSectionContent>[0];
type Item = CardProps["items"][number];

function SelectItemBox({
  item,
  itemKey,
  kind,
  selectedItems,
  toggleItem,
}: Pick<CardProps, "itemKey" | "selectedItems" | "toggleItem"> & {
  item: Item;
  kind: "item" | "card";
}) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return (
    <Checkbox
      checked={selectedItems.has(itemKey(item))}
      onCheckedChange={() => toggleItem(item)}
      aria-label={t("deleted-items.select", { name: String(item.name) })}
      data-testid={`checkbox-${kind}-${item.type}-${item.id}`}
    />
  );
}

function DeletedItemActions({
  item,
  handlePermanentDelete,
  handleRestore,
  permanentDeleteMutation,
  restoreMutation,
  setDetailItem,
}: Pick<
  CardProps,
  "handlePermanentDelete" | "handleRestore" | "permanentDeleteMutation" | "restoreMutation" | "setDetailItem"
> & { item: Item }) {
  const { t } = useModuleTranslation(deletedItemsCatalog);
  return (
    <div className="flex items-center justify-end gap-2">
      <Button
        aria-label={t("deleted-items.view")}
        variant="ghost"
        size="icon"
        onClick={(e) => {
          e.stopPropagation();
          setDetailItem(item);
        }}
        data-testid={`button-view-${item.type}-${item.id}`}
        data-remote-control-safe="true"
        data-remote-control-action="view-details"
      >
        <Eye className="h-4 w-4" />
      </Button>
      {item.type !== "orphanedPosSale" && (
        <Button
          variant="outline"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            handleRestore(item);
          }}
          disabled={restoreMutation.isPending || permanentDeleteMutation.isPending}
          data-testid={`button-restore-${item.type}-${item.id}`}
        >
          <RotateCcw className="h-4 w-4 me-1" />
          {t("deleted-items.restore")}
        </Button>
      )}
      <Button
        variant="destructive"
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          handlePermanentDelete(item);
        }}
        disabled={restoreMutation.isPending || permanentDeleteMutation.isPending}
        data-testid={`button-delete-permanent-${item.type}-${item.id}`}
      >
        <Trash2 className="h-4 w-4 me-1" />
        {t("deleted-items.deleteForever")}
      </Button>
    </div>
  );
}

function deletedItemColumns(props: CardProps): DataTableColumn<Item>[] {
  const { formatDisplayDate, itemKey, items, selectedItems, toggleAll, toggleItem } = props;
  return [
    {
      id: "select",
      header: (
        <Checkbox
          checked={items.length > 0 && items.every((item) => selectedItems.has(itemKey(item)))}
          onCheckedChange={() => toggleAll(items)}
          aria-label={deletedItemsText("deleted-items.selectAll")}
          data-testid="checkbox-select-all"
        />
      ),
      headerClassName: "w-10",
      cellProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: (item) => <SelectItemBox {...{ item, itemKey, selectedItems, toggleItem }} kind="item" />,
    },
    {
      id: "type",
      header: deletedItemsText("deleted-items.type"),
      cell: (item) => {
        const IconComponent = typeIcons[item.type] || Package;
        return (
          <div className="flex items-center gap-2">
            <IconComponent className="h-4 w-4 text-muted-foreground" />
            <Badge variant="outline">{typeLabels[item.type] || item.type}</Badge>
          </div>
        );
      },
    },
    {
      id: "code",
      header: deletedItemsText("deleted-items.code"),
      className: "font-mono text-sm",
      cell: (item) => item.code || "-",
    },
    { id: "name", header: deletedItemsText("deleted-items.name"), cell: (item) => <DeletedItemName item={item} /> },
    {
      id: "deletedAt",
      header: deletedItemsText("deleted-items.deletedAt"),
      cell: (item) =>
        item.deletedAt ? `${formatDisplayDate(item.deletedAt)} ${format(new Date(item.deletedAt), "h:mm a")}` : "-",
    },
    {
      id: "actions",
      header: deletedItemsText("deleted-items.actions"),
      align: "end",
      cell: (item) => (
        <DeletedItemActions
          item={item}
          handlePermanentDelete={props.handlePermanentDelete}
          handleRestore={props.handleRestore}
          permanentDeleteMutation={props.permanentDeleteMutation}
          restoreMutation={props.restoreMutation}
          setDetailItem={props.setDetailItem}
        />
      ),
    },
  ];
}
