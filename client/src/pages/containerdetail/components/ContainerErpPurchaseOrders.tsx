// Extracted from ./ContainerDetailErpView.tsx
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

import { SURFACE_CLASS } from "@/components/pageLook";
import { Button } from "@/components/ui/button";
import { Trash2, Edit } from "lucide-react";
import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote, MobileFilters } from "@/pages/stock-ledger/columnFilterParts";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";
import { containerPoItemColumns, type ContainerPoItemRow } from "./containerPoItemColumnHeaders";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog, ContainersMessage } from "@/i18n/catalog/containers";
import { sumRows } from "@/lib/sumRows";

type ErpPurchaseOrder = ContainerErpView["alphabetizedPos"][number];

const ITEM_NAME_COLUMN: DataTableColumn<ErpPurchaseOrder["items"][number]> = {
  id: "itemName",
  header: <ContainersMessage k="containers.itemName" />,
  className: "font-medium py-2",
  cell: (item) => item.itemName,
};

const quantityColumn = (fmtQty: ContainerErpView["fmtQty"]): DataTableColumn<ErpPurchaseOrder["items"][number]> => ({
  id: "qty",
  header: <ContainersMessage k="containers.qty" />,
  numeric: true,
  className: "py-2 text-muted-foreground",
  cell: (item) => fmtQty(item.quantity),
  total: (rows) => fmtQty(sumRows(rows, (item) => item.quantity)),
});

/** One item of a purchase order on a phone. */
function PurchaseOrderItemCard({
  m,
  v,
  item,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  item: ErpPurchaseOrder["items"][number];
}) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <div className="px-4 py-3 text-sm" data-testid={`row-item-${item.id}`}>
      <p className="font-medium mb-1.5">{item.itemName}</p>
      <div className="grid grid-cols-2 gap-2 text-muted-foreground text-xs min-[400px]:grid-cols-3">
        <div>
          <span className="block">{t("containers.qty")}</span>
          <span className="font-mono font-medium text-foreground">{v.fmtQty(item.quantity)}</span>
        </div>
        <div>
          <span className="block">{t("containers.rate")}</span>
          <span className="font-mono font-medium text-foreground">{m.formatAmount(item.rate)}</span>
        </div>
        <div>
          <span className="block">{t("containers.total")}</span>
          <span className="font-mono font-semibold text-foreground">{m.formatAmount(item.lineTotal)}</span>
        </div>
      </div>
    </div>
  );
}

function PurchaseOrderActions({
  m,
  v,
  po,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  po: ErpPurchaseOrder;
}) {
  const { t } = useModuleTranslation(containersCatalog);
  if ((m.isPropertiesContainer && !m.linkedTrade) || !m.canChangeExistingRecords) return null;
  if (m.linkedTrade && v.container.status !== "OTW") return null;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() =>
          m.setLocation(`${m.backUrl.startsWith("/properties") ? "/properties" : ""}/purchase-orders/${po.id}/edit`)
        }
        aria-label={t("containers.edit")}
        data-testid={`button-edit-po-${po.id}`}
      >
        <Edit className="h-4 w-4" />
      </Button>
      {!m.linkedTrade && (
        <Button
          variant="ghost"
          size="icon"
          onClick={voidAsync(() => m.handleDeletePO(po.id, po.poNumber))}
          disabled={m.deletePOMutation.isPending}
          aria-label={t("containers.delete")}
          data-testid={`button-delete-po-${po.id}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </>
  );
}

// Keep the menu's sort order within each PO and the original PO order unless sorted by PO.
function groupVisibleLines(pos: ErpPurchaseOrder[], rows: readonly ContainerPoItemRow[], sortByPo: boolean) {
  const groups = new Map<ErpPurchaseOrder, ErpPurchaseOrder["items"]>();
  for (const { po, item } of rows) {
    const items = groups.get(po);
    if (items) items.push(item);
    else groups.set(po, [item]);
  }
  const orders = sortByPo ? Array.from(groups.keys()) : pos.filter((po) => groups.has(po));
  return orders.map((po) => ({ ...po, items: groups.get(po) ?? [] }));
}

function usePurchaseOrderFilters(v: ContainerErpView) {
  const { selectedCompany } = useCompany();
  const lines = useMemo(
    () => v.alphabetizedPos.flatMap((po) => po.items.map((item) => ({ po, item }))),
    [v.alphabetizedPos]
  );
  const rules = useLoadedTableColumnMenus(
    lines,
    containerPoItemColumns,
    `container-po-items:${selectedCompany?.id ?? "none"}:${v.container.id}`,
    "container-po-items"
  );
  const shownPos = rules.active
    ? groupVisibleLines(v.alphabetizedPos, rules.filteredRows, rules.sort?.field === "po")
    : v.alphabetizedPos;
  return { lines, rules, shownPos };
}

export function ContainerErpPurchaseOrders({ m, v }: { m: ContainerDetailErpViewModel; v: ContainerErpView }) {
  const { t } = useModuleTranslation(containersCatalog);
  const { lines, rules, shownPos } = usePurchaseOrderFilters(v);
  return (
    <>
      {lines.length > 0 && (
        <MobileFilters className="md:hidden phone-land:flex" testId="container-po-items-filters">
          {containerPoItemColumns.fields.map((field) => rules.render(field, "mobile"))}
        </MobileFilters>
      )}
      {rules.active && (
        <FilteredNote
          shown={rules.filteredRows.length}
          total={lines.length}
          clear={rules.clear}
          testId="container-po-items-filtered"
        />
      )}
      {rules.active && shownPos.length === 0 && (
        <div className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">
          {t("containers.noItemsMatchColumn")}
        </div>
      )}
      {v.pos.length === 0 ? (
        <div className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">
          {t("containers.noPurchaseOrders")}
        </div>
      ) : (
        <div className="space-y-4">
          {shownPos.map((po, index) => (
            <div key={po.id} className={SURFACE_CLASS}>
              {/* PO header bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
                <div className="flex items-center gap-3">
                  {index === 0 && lines.length > 0 && (
                    <span className="hidden md:inline-flex phone-land:hidden">{rules.render("po", "desktop")}</span>
                  )}
                  <span className="font-semibold text-sm" data-testid={`text-po-${po.poNumber}`}>
                    {po.poNumber}
                  </span>
                  <span className="text-xs text-muted-foreground">{po.currency}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold tabular-nums">{m.formatAmount(po.itemsTotal)}</span>
                  <PurchaseOrderActions m={m} v={v} po={po} />
                </div>
              </div>

              {/* Items table — desktop */}
              <div className="hidden md:block phone-land:hidden">
                <PurchaseOrderItemsTable m={m} v={v} po={po} rules={rules} first={index === 0} />
              </div>

              {/* Items — mobile */}
              <div className="md:hidden phone-land:block divide-y">
                {po.items.map((item) => (
                  <PurchaseOrderItemCard key={item.id} m={m} v={v} item={item} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function PurchaseOrderItemsTable({
  m,
  v,
  po,
  rules,
  first,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  po: ErpPurchaseOrder;
  rules: ReturnType<typeof usePurchaseOrderFilters>["rules"];
  first: boolean;
}) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <DataTable
      columns={[
        first ? { ...ITEM_NAME_COLUMN, headerMenu: rules.render("item", "desktop") } : ITEM_NAME_COLUMN,
        first ? { ...quantityColumn(v.fmtQty), headerMenu: rules.render("qty", "desktop") } : quantityColumn(v.fmtQty),
        {
          id: "rate",
          header: t("containers.rate"),
          numeric: true,
          className: "py-2 text-muted-foreground",
          cell: (item) => m.formatAmount(item.rate),
        },
        {
          id: "total",
          header: t("containers.total"),
          numeric: true,
          className: "py-2 font-semibold",
          cell: (item) => m.formatAmount(item.lineTotal),
          total: (rows) => m.formatAmount(sumRows(rows, (item) => item.lineTotal)),
        },
      ]}
      rows={po.items}
      rowKey={(item) => item.id}
      rowProps={(item) => ({ "data-testid": `row-item-${item.id}`, className: "text-sm" })}
    />
  );
}
