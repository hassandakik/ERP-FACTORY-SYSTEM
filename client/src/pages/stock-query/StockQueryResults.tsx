import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockDirectoryCatalog } from "@/i18n/catalog/stock-directory";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { activationProps } from "@/lib/keyboardActivation";
import { Package } from "lucide-react";
import { BLUE_HEAD_CLASS, SURFACE_CLASS, TABLE_OPTIONS_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import type { StockQueryItem } from "./savedStockQuery";

/** Same results presentation online and in the unlocked read-only workspace. */
export function StockQueryResults({
  items,
  companyId,
  showDensityControl,
  renderHeader,
  onItemClick,
  selectedId,
}: {
  items: readonly StockQueryItem[];
  companyId: number | undefined;
  showDensityControl?: boolean;
  renderHeader?: (field: "code" | "name" | "status") => ReactNode;
  onItemClick?: (item: StockQueryItem) => void;
  selectedId?: number;
}) {
  const { t } = useModuleTranslation(stockDirectoryCatalog);
  return (
    <>
      {/* Desktop table */}
      <ErpListTable
        pageKey="stock-query"
        companyId={companyId}
        showDensityControl={showDensityControl}
        scrollLabel={t("stockDirectory.queryResults")}
        wrapperClassName={cn(SURFACE_CLASS, BLUE_HEAD_CLASS, TABLE_OPTIONS_CLASS, "hidden md:block phone-land:hidden")}
      >
        <TableHeader className="sticky top-0 z-30 bg-muted">
          <TableRow className="h-11">
            <TableHead className="text-start px-4 font-medium w-32">
              {renderHeader?.("code") ?? t("stockDirectory.code")}
            </TableHead>
            <TableHead className="text-start px-4 font-medium">
              {renderHeader?.("name") ?? t("stockDirectory.name")}
            </TableHead>
            <TableHead className="text-start px-4 font-medium w-24">
              {renderHeader?.("status") ?? t("stockDirectory.status")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                {t("stockDirectory.noMatch")}.
              </TableCell>
            </TableRow>
          )}
          {items.map((item) => (
            <StockQueryRow key={item.id} item={item} selected={item.id === selectedId} onItemClick={onItemClick} />
          ))}
        </TableBody>
      </ErpListTable>

      {/* Mobile list */}
      <StockQueryMobileList items={items} onItemClick={onItemClick} />
    </>
  );
}

function StockQueryMobileList({
  items,
  onItemClick,
}: Pick<Parameters<typeof StockQueryResults>[0], "items" | "onItemClick">) {
  const { t } = useModuleTranslation(stockDirectoryCatalog);
  return (
    <div className="md:hidden phone-land:block space-y-1.5">
      {items.length === 0 && <EmptyState title={t("stockDirectory.noMatch")} />}
      {items.map((item) => (
        <div
          key={item.id}
          className={
            "flex items-center gap-3 rounded-xl border bg-card px-4 py-3" +
            (onItemClick ? " cursor-pointer hover:bg-muted/30 transition-colors" : "")
          }
          {...(onItemClick ? activationProps(() => onItemClick(item)) : {})}
          data-testid={`row-stock-item-${item.id}`}
        >
          <Package className="h-4 w-4 text-muted-foreground shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-sm truncate" data-testid={`button-item-name-${item.id}`}>
              {item.name}
            </div>
            <div className="text-xs text-muted-foreground font-mono mt-0.5">{item.code}</div>
          </div>
          <Badge variant={item.active ? "success" : "secondary"} className="text-xs shrink-0">
            {item.active ? t("stockDirectory.active") : t("stockDirectory.inactive")}
          </Badge>
        </div>
      ))}
    </div>
  );
}

function StockQueryRow({
  item,
  selected,
  onItemClick,
}: {
  item: StockQueryItem;
  selected: boolean;
  onItemClick?: (item: StockQueryItem) => void;
}) {
  const { t } = useModuleTranslation(stockDirectoryCatalog);
  return (
    <TableRow
      className={cn(
        "border-t",
        onItemClick && "cursor-pointer transition-colors hover:bg-muted/30",
        selected && "[&>td]:bg-primary/10! [&>td:first-child]:border-s-4 [&>td:first-child]:border-primary"
      )}
      aria-selected={selected || undefined}
      onClick={onItemClick ? () => onItemClick(item) : undefined}
      data-testid={`row-stock-item-${item.id}`}
    >
      <TableCell className="px-4 py-3 text-muted-foreground font-mono text-xs" data-testid={`code-${item.id}`}>
        {item.code}
      </TableCell>
      <TableCell className="px-4 py-3 font-medium" data-testid={`button-item-name-${item.id}`}>
        <div className="flex items-center gap-2">
          <Package className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          {item.name}
        </div>
      </TableCell>
      <TableCell className="px-4 py-3" data-testid={`status-${item.id}`}>
        <Badge variant={item.active ? "success" : "secondary"} className="text-xs">
          {item.active ? t("stockDirectory.active") : t("stockDirectory.inactive")}
        </Badge>
      </TableCell>
    </TableRow>
  );
}
