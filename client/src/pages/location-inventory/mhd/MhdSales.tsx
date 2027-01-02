import { formatUsd } from "@/lib/moneyDisplay";
import { formatQuantity } from "@/lib/format";
import { createContext, useContext } from "react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { MhdMatches } from "@shared/mhdInventory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryText, locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export type Comparison = {
  companies: { id: number; name: string }[];
  data?: MhdMatches;
  start: string | null;
  end: string;
  label: string;
};
export const MhdSales = createContext<Comparison | null>(null);
function price(value: number | null) {
  return value === null ? "—" : formatUsd(value);
}
export function details(view: Comparison, id: number) {
  const rows = view.companies.map((c) => {
    const link = view.data?.items[id]?.[c.id];
    return {
      ...c,
      metrics: typeof link === "number" ? view.data?.performance?.[link] : undefined,
      conflict: link === "conflict",
    };
  });
  const values = rows.flatMap((r) => (r.metrics ? [r.metrics] : []));
  const total = (key: "sold" | "stock") => values.reduce((sum, m) => sum + m[key], 0);
  const start = view.start ?? values.flatMap((m) => (m.first ? [m.first] : [])).sort()[0];
  const days = start ? differenceInCalendarDays(parseISO(view.end), parseISO(start)) + 1 : 0;
  const daily = days > 0 ? total("sold") / days : null;
  return {
    rows,
    partial: values.length !== rows.length,
    sold: values.length ? total("sold") : null,
    stock: total("stock"),
    daily,
  };
}
export function MhdName({ name }: { id: number; name: string }) {
  return <>{name}</>;
}

export function SoldHeader() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const view = useContext(MhdSales);
  if (!view) return null;
  return (
    <>
      <BeirutStockHeader />
      <th className="px-3 text-end whitespace-nowrap" title={view.label}>
        {t("location-inventory.qtySold")}
      </th>
      <th className="px-3 text-end" title={view.label}>
        {t("location-inventory.avgSellingPrice")}
      </th>
      <th className="px-3 text-end" title={view.label}>
        {t("location-inventory.lowestSellingPrice")}
      </th>
      <th className="px-3 text-end" title={view.label}>
        {t("location-inventory.highestSellingPrice")}
      </th>
    </>
  );
}
export function BeirutStockHeader() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <th className="px-3 text-end whitespace-nowrap" title={t("location-inventory.beirutFactoryAvailable")} scope="col">
      {t("location-inventory.beirutFactory")}
      <span className="block text-xs font-normal">{t("location-inventory.beirutFactoryStockBl")}</span>
    </th>
  );
}

export function BeirutStockCell({
  value,
  total,
  partial,
  title,
}: {
  value?: number | "conflict";
  total?: number;
  partial?: boolean;
  title?: string;
}) {
  return (
    <td
      title={
        title ??
        (value === "conflict"
          ? locationInventoryText("location-inventory.conflictingCodes")
          : value === undefined
            ? locationInventoryText("location-inventory.noMatch")
            : locationInventoryText("location-inventory.beirutFactoryBl"))
      }
      className="px-3 text-end font-semibold tabular-nums text-primary"
    >
      {total !== undefined
        ? formatQuantity(total) + (partial ? "*" : "")
        : typeof value === "number"
          ? formatQuantity(value)
          : "—"}
    </td>
  );
}

function FactoryCell({ id, rows }: { id?: number; rows?: { stockItemId: number }[] }) {
  const stock = useContext(MhdSales)?.data?.beirutStock;
  const value = id === undefined ? undefined : stock?.[id];
  const counts = rows?.flatMap((row) => {
    const qty = stock?.[row.stockItemId];
    return typeof qty === "number" ? [qty] : [];
  });
  const total = counts?.length ? counts.reduce((a, b) => a + b, 0) : undefined;
  const title = rows
    ? locationInventoryText("location-inventory.matchedItemsOf", { matched: counts?.length ?? 0, total: rows.length })
    : value === "conflict"
      ? locationInventoryText("location-inventory.conflictingCodes")
      : value === undefined
        ? locationInventoryText("location-inventory.noMatch")
        : locationInventoryText("location-inventory.beirutFactoryBl");
  return <BeirutStockCell value={value} total={total} partial={counts?.length !== rows?.length} title={title} />;
}

export function sellingPrices(view: Comparison, id: number) {
  const d = details(view, id);
  const metrics = d.rows.flatMap((row) => (row.metrics ? [row.metrics] : []));
  const gross = metrics.reduce((sum, m) => sum + m.gross, 0);
  const revenue = metrics.reduce((sum, m) => sum + m.revenue, 0);
  const lows = metrics.flatMap((m) => (m.minSellingPrice == null ? [] : [m.minSellingPrice]));
  const highs = metrics.flatMap((m) => (m.maxSellingPrice == null ? [] : [m.maxSellingPrice]));
  return {
    sold: d.sold,
    partial: d.partial,
    average: gross > 0 ? revenue / gross : null,
    low: lows.length ? Math.min(...lows) : null,
    high: highs.length ? Math.max(...highs) : null,
  };
}

export function SoldCell({ id, rows }: { id?: number; rows?: { stockItemId: number }[] }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const view = useContext(MhdSales);
  if (!view) return null;
  const d = id !== undefined ? sellingPrices(view, id) : null;
  const title = d?.partial ? t("location-inventory.matchedCompaniesOnly") : view.label;
  const marker = d?.partial ? "*" : "";
  return (
    <>
      <FactoryCell id={id} rows={rows} />
      <td className="px-3 text-end font-semibold tabular-nums" title={title}>
        {d?.sold != null ? formatQuantity(d.sold) + marker : "—"}
      </td>
      {[d?.average, d?.low, d?.high].map((value, index) => (
        <td key={index} className="px-3 text-end tabular-nums whitespace-nowrap" title={title}>
          {value == null ? "—" : price(value) + marker}
        </td>
      ))}
    </>
  );
}
