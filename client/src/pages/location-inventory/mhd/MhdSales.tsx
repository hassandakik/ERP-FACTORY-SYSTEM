import { formatMoneyNumber } from "@/lib/moneyDisplay";
import { formatQuantity } from "@/lib/format";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { createContext, useContext, useState, useRef, useEffect } from "react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { MhdMatches, MhdPerformance } from "@shared/mhdInventory";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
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
  return value === null ? "—" : formatMoneyNumber(value);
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
function Metrics({ m }: { m: MhdPerformance }) {
  return (
    <>
      <td>{price(m.low)}</td>
      <td>{price(m.high)}</td>
      <td>{formatQuantity(m.sold)}</td>
      <td>{formatQuantity(m.stock)}</td>
    </>
  );
}
export function SalesPanel({ view, id, name }: { view: Comparison; id: number; name: string }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const d = details(view, id);
  return (
    <>
      <strong>{name}</strong>
      <p className="text-muted-foreground">{tNode("location-inventory.usdPerUnit", { label: view.label })}</p>
      <div className="overflow-auto max-h-[45vh] my-2">
        <MobileCardsTable mobileLayout="scroll" className="w-full text-end tabular-nums [&_td]:p-1 [&_th]:p-1">
          <thead>
            <tr>
              <th className="text-start">{t("location-inventory.company")}</th>
              <th>{t("location-inventory.avgLow")}</th>
              <th>{t("location-inventory.avgHigh")}</th>
              <th>{t("location-inventory.sold")}</th>
              <th>{t("location-inventory.stock")}</th>
            </tr>
          </thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="text-start">{r.name}</td>
                {r.metrics ? (
                  <Metrics m={r.metrics} />
                ) : (
                  <td colSpan={4}>
                    {r.conflict ? t("location-inventory.conflictingCodes") : t("location-inventory.noMatch")}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {d.sold !== null && (
            <tfoot>
              <tr className="border-t font-semibold">
                <td className="text-start">
                  {d.partial ? t("location-inventory.matched") : t("location-inventory.total")}
                </td>
                <td />
                <td />
                <td>{formatQuantity(d.sold)}</td>
                <td>{formatQuantity(d.stock)}</td>
              </tr>
            </tfoot>
          )}
        </MobileCardsTable>
      </div>
      {d.sold !== null && d.daily !== null && (
        <p>
          {tNode("location-inventory.soldDay", {
            daily: formatQuantity(d.daily),
            value:
              d.daily > 0
                ? t("location-inventory.stockDaysLeft", { days: Math.max(0, d.stock / d.daily).toFixed(1) })
                : t("location-inventory.noPositiveNetSales"),
          })}
        </p>
      )}
      <p className="text-muted-foreground">{t("location-inventory.lowsAndHighsAveraged")}</p>
    </>
  );
}

export function MhdName({ id, name }: { id: number; name: string }) {
  const view = useContext(MhdSales);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!view?.data) return <>{name}</>;
  const close = () => {
    cancel();
    timer.current = window.setTimeout(() => setOpen(false), 180);
  };
  const show = () => {
    cancel();
    setOpen(true);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span
          tabIndex={0}
          aria-haspopup="dialog"
          aria-expanded={open}
          onMouseEnter={() => {
            if (!document.activeElement?.matches("input[data-mhd-qty]")) show();
          }}
          onMouseLeave={close}
          onFocus={show}
          onBlur={close}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              show();
            }
          }}
          onClick={(e) => {
            if (window.matchMedia?.("(hover: hover) and (pointer: fine)").matches && e.detail > 0) return;
            e.preventDefault();
            e.stopPropagation();
            show();
          }}
        >
          {name}
        </span>
      </PopoverAnchor>
      <PopoverContent
        aria-label={locationInventoryText("location-inventory.nameSales", { name })}
        className="w-[96vw] sm:w-[460px] max-w-[96vw] p-3 text-xs"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={cancel}
        onMouseLeave={close}
        onClick={(e) => e.stopPropagation()}
      >
        <SalesPanel id={id} view={view} name={name} />
      </PopoverContent>
    </Popover>
  );
}

export function SoldHeader() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const view = useContext(MhdSales);
  return view ? (
    <>
      <th className="px-3 text-end whitespace-nowrap" title={view.label}>
        {t("location-inventory.sold")}
      </th>
      {view.data?.beirutStock && <BeirutStockHeader />}
    </>
  ) : null;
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
  if (!stock) return null;
  const value = id === undefined ? undefined : stock[id];
  const counts = rows?.flatMap((row) => {
    const qty = stock[row.stockItemId];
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

export function SoldCell({ id, rows }: { id?: number; rows?: { stockItemId: number }[] }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const view = useContext(MhdSales);
  if (!view) return null;
  if (!id)
    return (
      <>
        <td />
        <FactoryCell rows={rows} />
      </>
    );
  let sold = 0,
    matched = 0;
  for (const company of view.companies) {
    const link = view.data?.items[id]?.[company.id];
    const m = typeof link === "number" ? view.data?.performance?.[link] : undefined;
    if (m) {
      sold += m.sold;
      matched++;
    }
  }
  const d = { sold: matched ? sold : null, partial: matched < view.companies.length };
  return (
    <>
      <td
        className="text-end px-3 font-semibold tabular-nums"
        title={d.partial ? t("location-inventory.matchedCompaniesOnly") : view.label}
      >
        {d.sold === null ? "—" : formatQuantity(d.sold) + (d.partial ? "*" : "")}
      </td>
      <FactoryCell id={id} />
    </>
  );
}
