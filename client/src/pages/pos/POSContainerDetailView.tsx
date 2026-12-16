// Extracted from ./POSContainerDetail.tsx
import { Boxes, CalendarClock, CheckCircle2, FileClock, MapPin, Package, Truck, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { SearchField } from "@/components/ui/search-field";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { voidAsync } from "@/lib/voidAsync";

export interface PosContainerItem {
  itemName: string;
  itemCode: string;
  quantity: string;
}

const containerItemColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  { item: "Item Name", quantity: "Qty" },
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

function formatQty(value: string | number): string {
  const quantity = Number.parseFloat(String(value));
  if (!Number.isFinite(quantity)) return "0";
  return formatNumber(quantity, { minimumFractionDigits: 0, maximumFractionDigits: 3 });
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
        title={t("pos.pOSContainerDetailView.container", { containerNumber: String(data.container.containerNumber) })}
        meta={<Badge variant="outline">{data.container.status}</Badge>}
        subtitle="Item quantities only — cost and freight stay hidden for POS users."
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

      <div className="grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card/60 p-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("pos.pOSContainerDetailView.totalQty")}
            </p>
            <Boxes className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid="text-pos-container-total-qty">
            {formatQty(data.totalQty)}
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
            {data.container.numberPlate || "Not assigned"}
          </p>
        </div>
      </div>

      <div className="shrink-0 rounded-xl border bg-card/40 p-3 shadow-xs">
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
              {data.container.docsSentDate ? formatDisplayDate(data.container.docsSentDate) : "Not sent"}
            </p>
          </div>
        </div>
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
        <Table mobileLayout="cards">
          <TableHeader className="sticky top-0 z-10 bg-background">
            <TableRow>
              <TableHead className="w-16 text-center">{t("pos.pOSContainerDetailView.no")}</TableHead>
              <TableHead>
                <span className="sm:hidden">{t("pos.pOSContainerDetailView.itemName")}</span>
                <span className="hidden sm:inline">{itemHeaders.render("item", "desktop")}</span>
              </TableHead>
              <TableHead className="w-32 text-end">
                <span className="sm:hidden">{t("pos.pOSContainerDetailView.qty")}</span>
                <span className="hidden sm:inline">{itemHeaders.render("quantity", "desktop")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayedItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="h-32 text-center text-muted-foreground">
                  {itemHeaders.active
                    ? "No items match these column rules"
                    : search
                      ? "No items match your search"
                      : "No items found in this container"}
                </TableCell>
              </TableRow>
            ) : (
              displayedItems.map((item, index) => (
                <TableRow
                  key={`${item.itemCode}-${item.itemName}-${index}`}
                  className="transition-colors hover:bg-muted/40"
                  data-testid={`row-pos-container-item-${index}`}
                >
                  <TableCell className="text-center text-muted-foreground tabular-nums">{index + 1}</TableCell>
                  <TableCell className="font-medium">{item.itemName}</TableCell>
                  <TableCell className="text-end font-medium tabular-nums">{formatQty(item.quantity)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell />
              <TableCell className="font-semibold">{t("pos.pOSContainerDetailView.totalQty")}</TableCell>
              <TableCell className="text-end text-base font-bold tabular-nums">{formatQty(data.totalQty)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
