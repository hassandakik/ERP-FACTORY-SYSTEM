// Extracted from ./POSContainerDetail.tsx
import { DataTable } from "@/components/ui/data-table";
import { formatQuantity } from "@/lib/format";
import { Boxes, CalendarClock, CheckCircle2, FileClock, MapPin, Package, Truck, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { SearchField } from "@/components/ui/search-field";
import type { Dispatch, SetStateAction } from "react";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
import { voidAsync } from "@/lib/voidAsync";

export interface PosContainerItem {
  itemName: string;
  itemCode: string;
  quantity: string;
}

const containerItemColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  {
    get item() {
      return posText("pos.itemName");
    },
    get quantity() {
      return posText("pos.qty");
    },
  },
  { item: "text", quantity: "number" },
  {
    item: (row: PosContainerItem) => row.itemName,
    quantity: (row: PosContainerItem) => row.quantity,
  }
);

export interface PosContainerDetailResponse {
  container: {
    id: number;
    containerNumber: string;
    supplierName: string | null;
    supplierCode: string | null;
    status: string;
    eta: string | null;
    numberPlate: string | null;
    trackingLocation: string | null;
    agent: string | null;
    transporter: string | null;
    docReceived: boolean | null;
    docsSentDate: string | null;
  };
  items: PosContainerItem[];
  totalQty: number;
}

export function POSContainerDetailView({
  data,
  exportNoCostNoFreight,
  supplier,
  formatDisplayDate,
  search,
  setSearch,
  filteredItems,
}: {
  data: PosContainerDetailResponse;
  exportNoCostNoFreight: () => Promise<void>;
  supplier: string;
  formatDisplayDate: (date: Date | string) => string;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  filteredItems: PosContainerItem[];
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const itemHeaders = useLoadedTableColumnMenus(
    filteredItems,
    containerItemColumns,
    `pos-container-detail:${data.container.id}:${search}`,
    "pos-container-detail-items"
  );
  const displayedItems = itemHeaders.filteredRows;
  return (
    <div
      className="flex h-full min-h-0 flex-col gap-4 overflow-hidden p-3 sm:p-4 lg:p-5"
      data-testid="pos-container-detail-page"
    >
      <PageHeader
        title={t("pos.pOSContainerDetailView.container", { containerNumber: data.container.containerNumber })}
        meta={<Badge variant="outline">{data.container.status}</Badge>}
        subtitle={t("pos.itemQuantitiesOnlyCost")}
        backTarget="/pos-containers"
        backButtonTestId="button-pos-container-back"
      >
        <ExportButton
          kind="excel"
          label={t("pos.pOSContainerDetailView.exportExcelNoCostNoFreight")}
          variant="default"
          onClick={voidAsync(exportNoCostNoFreight)}
          data-testid="button-pos-container-no-cost-export"
        />
      </PageHeader>

      <ContainerSummaryCards data={data} supplier={supplier} />

      <div className="shrink-0 rounded-xl border bg-card/40 p-3 shadow-xs">
        <ContainerTrackingFacts data={data} formatDisplayDate={formatDisplayDate} />
      </div>

      <div className="shrink-0 rounded-xl border bg-card/40 p-3 shadow-xs">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <SearchField
            value={search}
            onValueChange={setSearch}
            placeholder={t("pos.pOSContainerDetailView.searchItemNameOrCode")}
            wrapperClassName="w-full sm:max-w-md"
            data-testid="input-pos-container-item-search"
          />
          <p className="text-sm text-muted-foreground">
            {tNode("pos.pOSContainerDetailView.ofItemLines", {
              count: filteredItems.length,
              count2: data.items.length,
            })}
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border bg-card/30 shadow-xs" data-table-scroll-region>
        {itemHeaders.active && (
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
            <span>
              {tNode("pos.pOSContainerDetailView.showingOfSearchedItemLinesPosted", {
                count: displayedItems.length,
                count2: filteredItems.length,
              })}
            </span>
            <button type="button" className="underline" onClick={itemHeaders.clear}>
              {t("pos.pOSContainerDetailView.clearColumnFilters")}
            </button>
          </div>
        )}
        <div
          className="flex flex-wrap gap-1 border-b px-3 py-2 sm:hidden"
          aria-label={t("pos.pOSContainerDetailView.containerItemColumnFilters")}
        >
          {containerItemColumns.fields.map((field) => itemHeaders.render(field, "mobile"))}
        </div>
        <ContainerItemsTable data={data} displayedItems={displayedItems} itemHeaders={itemHeaders} search={search} />
      </div>
    </div>
  );
}

function ContainerSummaryCards({ data, supplier }: { data: PosContainerDetailResponse; supplier: string }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
      <div className="rounded-xl border bg-card/60 p-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("pos.pOSContainerDetailView.totalQty")}
          </p>
          <Boxes className="h-4 w-4 text-primary" aria-hidden="true" />
        </div>
        <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid="text-pos-container-total-qty">
          {formatQuantity(data.totalQty)}
        </p>
      </div>
      <div className="rounded-xl border bg-card/60 p-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("pos.pOSContainerDetailView.itemLines")}
          </p>
          <Package className="h-4 w-4 text-primary" aria-hidden="true" />
        </div>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{data.items.length}</p>
      </div>
      <div className="rounded-xl border bg-card/60 p-3 shadow-xs">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {t("pos.pOSContainerDetailView.supplier")}
        </p>
        <p className="mt-2 truncate text-base font-semibold" title={supplier}>
          {supplier}
        </p>
      </div>
      <div className="rounded-xl border bg-card/60 p-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("pos.pOSContainerDetailView.truck")}
          </p>
          <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
        </div>
        <p className="mt-2 truncate font-mono text-base font-semibold">
          {data.container.numberPlate || t("pos.notAssigned")}
        </p>
      </div>
    </div>
  );
}

function ContainerTrackingFacts({
  data,
  formatDisplayDate,
}: {
  data: PosContainerDetailResponse;
  formatDisplayDate: (date: Date | string) => string;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <div>
        <p className="text-xs text-muted-foreground">ETA</p>
        <p className="mt-1 flex items-center gap-1.5 font-medium">
          <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {data.container.eta ? formatDisplayDate(data.container.eta) : "—"}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("pos.pOSContainerDetailView.location")}</p>
        <p className="mt-1 flex items-center gap-1.5 font-medium">
          <MapPin className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {data.container.trackingLocation || "—"}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("pos.pOSContainerDetailView.agent")}</p>
        <p className="mt-1 flex items-center gap-1.5 font-medium">
          <UserRound className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {data.container.agent || "—"}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("pos.pOSContainerDetailView.transporter")}</p>
        <p className="mt-1 flex items-center gap-1.5 font-medium">
          <Truck className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {data.container.transporter || "—"}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("pos.pOSContainerDetailView.docs")}</p>
        <div className="mt-1">
          {data.container.docReceived ? (
            <Badge variant="success" className="gap-1 hover:bg-success-soft">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {t("pos.pOSContainerDetailView.received")}
            </Badge>
          ) : (
            <Badge variant="secondary">{t("pos.pOSContainerDetailView.pending")}</Badge>
          )}
        </div>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("pos.pOSContainerDetailView.docsSent")}</p>
        <p className="mt-1 flex items-center gap-1.5 font-medium">
          <FileClock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {data.container.docsSentDate ? formatDisplayDate(data.container.docsSentDate) : t("pos.notSent")}
        </p>
      </div>
    </div>
  );
}

function ContainerItemsTable({
  data,
  displayedItems,
  itemHeaders,
  search,
}: {
  data: PosContainerDetailResponse;
  displayedItems: PosContainerItem[];
  itemHeaders: ReturnType<typeof useLoadedTableColumnMenus<PosContainerItem, "item" | "quantity">>;
  search: string;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <DataTable
      footerWhenEmpty
      rows={displayedItems}
      rowKey={(item, index) => `${item.itemCode}-${item.itemName}-${index}`}
      rowProps={(item, index) => ({
        className: "transition-colors hover:bg-muted/40",
        "data-testid": `row-pos-container-item-${index}`,
      })}
      emptyMessage={
        itemHeaders.active ? t("pos.noItemsMatchThese") : search ? t("pos.noItemsMatchYour") : t("pos.noItemsFoundIn")
      }
      columns={[
        {
          id: "no",
          header: t("pos.pOSContainerDetailView.no"),
          align: "center",
          className: "text-muted-foreground tabular-nums",
          headerClassName: "w-16",
          cell: (item, index) => index + 1,
        },
        {
          id: "itemName",
          header: (
            <>
              <span className="sm:hidden">{t("pos.pOSContainerDetailView.itemName")}</span>
              <span className="hidden sm:inline">{itemHeaders.render("item", "desktop")}</span>
            </>
          ),
          className: "font-medium",
          cell: (item) => item.itemName,
          footer: t("pos.pOSContainerDetailView.totalQty"),
          footerClassName: "font-semibold",
        },
        {
          id: "qty",
          header: (
            <>
              <span className="sm:hidden">{t("pos.pOSContainerDetailView.qty")}</span>
              <span className="hidden sm:inline">{itemHeaders.render("quantity", "desktop")}</span>
            </>
          ),
          align: "end",
          className: "font-medium tabular-nums",
          headerClassName: "w-32",
          cell: (item) => formatQuantity(item.quantity),
          footer: formatQuantity(data.totalQty),
          footerClassName: "text-base font-bold tabular-nums",
        },
      ]}
    />
  );
}
