import { DataTable } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/format/numbers";
import { createContext, useContext, useState, useRef, useEffect } from "react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { MhdMatches } from "@shared/mhdInventory";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";

export type Comparison = {
  companies: { id: number; name: string }[];
  data?: MhdMatches;
  start: string | null;
  end: string;
  label: string;
};
export const MhdSales = createContext<Comparison | null>(null);
function units(value: number) {
  return formatNumber(value, { maximumFractionDigits: 3 });
}
function price(value: number | null) {
  return value === null ? "—" : formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
  const total = (key: "sold" | "stock" | "gross" | "revenue") => values.reduce((sum, m) => sum + m[key], 0);
  const start = view.start ?? values.flatMap((m) => (m.first ? [m.first] : [])).sort()[0];
  const days = start ? differenceInCalendarDays(parseISO(view.end), parseISO(start)) + 1 : 0;
  const daily = days > 0 ? total("sold") / days : null;
  return {
    rows,
    partial: values.length !== rows.length,
    sold: values.length ? total("sold") : null,
    stock: total("stock"),
    avg: total("gross") ? total("revenue") / total("gross") : null,
    daily,
  };
}
type SaleRow = ReturnType<typeof details>["rows"][number];
function metric(row: SaleRow, key: "low" | "average" | "high" | "stock" | "sold") {
  const m = row.metrics;
  if (!m) return key === "low" ? (row.conflict ? "Conflicting codes" : "No match") : null;
  return key === "stock" || key === "sold" ? units(m[key]) : price(m[key]);
}
function Panel({ view, id, name }: { view: Comparison; id: number; name: string }) {
  const d = details(view, id);
  return (
    <>
      <strong>{name}</strong>
      <p className="text-muted-foreground">{view.label} · USD per unit</p>
      <div className="overflow-auto max-h-[45vh] my-2">
        <DataTable
          rows={d.rows}
          rowKey={(r) => r.id}
          mobileLayout="scroll"
          density="compact"
          className="text-xs [&_td]:p-1 [&_th]:p-1"
          columns={[
            {
              id: "company",
              header: "Company",
              cell: (r) => r.name,
              footer: d.sold === null ? undefined : d.partial ? "Matched" : "Total",
            },
            { id: "low", header: "Avg low", numeric: true, cell: (r) => metric(r, "low") },
            {
              id: "average",
              header: "Avg",
              numeric: true,
              className: "font-semibold",
              cell: (r) => metric(r, "average"),
              footer: d.sold === null ? undefined : price(d.avg),
            },
            { id: "high", header: "Avg high", numeric: true, cell: (r) => metric(r, "high") },
            {
              id: "sold",
              header: "Sold",
              numeric: true,
              cell: (r) => metric(r, "sold"),
              footer: d.sold === null ? undefined : units(d.sold),
            },
            {
              id: "stock",
              header: "Stock",
              numeric: true,
              cell: (r) => metric(r, "stock"),
              footer: d.sold === null ? undefined : units(d.stock),
            },
          ]}
        />
      </div>
      {d.sold !== null && d.daily !== null && (
        <p>
          {units(d.daily)} sold/day ·{" "}
          {d.daily > 0 ? Math.max(0, d.stock / d.daily).toFixed(1) + " days of stock" : "No positive net sales"}
        </p>
      )}
      <p className="text-muted-foreground">Lows and highs averaged across selling locations. Sold includes returns.</p>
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
          onMouseEnter={show}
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
        aria-label={name + " sales"}
        className="w-[96vw] sm:w-[460px] max-w-[96vw] p-3 text-xs"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={cancel}
        onMouseLeave={close}
        onClick={(e) => e.stopPropagation()}
      >
        <Panel id={id} view={view} name={name} />
      </PopoverContent>
    </Popover>
  );
}

export function SoldHeader() {
  const view = useContext(MhdSales);
  return view ? (
    <th className="px-3 text-end whitespace-nowrap" title={view.label}>
      Sold
    </th>
  ) : null;
}
export function SoldCell({ id }: { id?: number }) {
  const view = useContext(MhdSales);
  if (!view) return null;
  if (!id) return <td />;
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
    <td className="text-end px-3 font-semibold tabular-nums" title={d.partial ? "Matched companies only" : view.label}>
      {d.sold === null ? "—" : units(d.sold) + (d.partial ? "*" : "")}
    </td>
  );
}
