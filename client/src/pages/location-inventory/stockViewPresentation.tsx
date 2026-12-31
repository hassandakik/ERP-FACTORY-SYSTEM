import type { ReactNode } from "react";
import { Package, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { formatCount } from "@/lib/format/numbers";

export const stockTableClass = "w-full text-sm border-collapse";
export const stockHeaderClass = "sticky top-0 z-30 bg-muted";
export const stockHeaderRowClass = "bg-muted/60 border-b";
export const stockNameHeaderClass =
  "text-start px-4 py-2.5 font-medium text-muted-foreground whitespace-nowrap sticky start-0 bg-muted z-10";
export const stockNumberHeaderClass = "text-end px-4 py-2.5 font-medium text-muted-foreground whitespace-nowrap";
export const stockNameCellClass = "px-4 py-2 font-medium sticky start-0 z-10 bg-background";
export const stockQuantityCellClass = "px-4 py-2 text-end font-mono whitespace-nowrap text-muted-foreground";
export const stockFooterClass = "bg-muted/50 border-t-2 font-semibold";

export function StockFilterBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-col sm:flex-row flex-wrap gap-3 p-4 border-b">{children}</div>;
}

export function StockStats({
  itemCount,
  locationCount,
  children,
}: {
  itemCount: number;
  locationCount: number;
  children?: ReactNode;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="flex flex-wrap gap-3 mb-4">
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <Package className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">{formatCount(itemCount)}</span>
        <span className="text-xs text-muted-foreground">{t("location-inventory.items")}</span>
      </div>
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <Warehouse className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">{formatCount(locationCount)}</span>
        <span className="text-xs text-muted-foreground">{t("location-inventory.locations")}</span>
      </div>
      {children}
    </div>
  );
}

export function StockLocationPicker({
  value,
  onChange,
  options,
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { key: string; name: string }[];
  testId?: string;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <Select value={value || "__all__"} onValueChange={(v) => onChange(v === "__all__" ? "" : v)}>
      <SelectTrigger className="w-full sm:w-48" aria-label={t("location-inventory.location")} data-testid={testId}>
        <SelectValue placeholder={t("location-inventory.allLocations")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">{t("location-inventory.allLocations")}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.key} value={option.key}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function StockGroupHeading({
  groupName,
  count,
  colSpan,
  quantity,
  children,
  stickyLabels = false,
}: {
  groupName: string;
  count: number;
  colSpan: number;
  quantity?: string;
  children?: ReactNode;
  stickyLabels?: boolean;
}) {
  const { tNode } = useModuleTranslation(locationInventoryCatalog);
  return (
    <tr className={stickyLabels ? "bg-muted" : "bg-muted/30"} data-stock-group-heading>
      <td colSpan={colSpan} className={stickyLabels ? "px-4 py-1.5" : "px-4 py-1.5 sticky start-0 bg-muted/30 z-10"}>
        <div className="flex items-center justify-between gap-4">
          <span
            className={
              "text-xs font-semibold text-muted-foreground uppercase tracking-wide" +
              (stickyLabels ? " sticky start-4 z-10 bg-muted max-w-[50vw] truncate" : "")
            }
          >
            {groupName}
            <span className="ms-2 font-normal normal-case text-muted-foreground/70">
              {tNode("location-inventory.items2", { count })}
            </span>
          </span>
          <span
            className={
              "text-xs font-mono text-muted-foreground whitespace-nowrap" +
              (stickyLabels ? " sticky end-4 z-10 bg-muted" : "")
            }
          >
            {quantity !== undefined && tNode("location-inventory.units", { groupTotal: quantity })}
            {children}
          </span>
        </div>
      </td>
    </tr>
  );
}

export function ZeroStockToggle({
  showZeroStock,
  setShowZeroStock,
}: {
  showZeroStock: boolean;
  setShowZeroStock: (show: boolean) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <Button
      type="button"
      variant={showZeroStock ? "default" : "outline"}
      aria-pressed={showZeroStock}
      onClick={() => setShowZeroStock(!showZeroStock)}
      data-testid="button-combined-zero-stock"
    >
      {showZeroStock ? t("location-inventory.hide0Stock") : t("location-inventory.show0Stock")}
    </Button>
  );
}
