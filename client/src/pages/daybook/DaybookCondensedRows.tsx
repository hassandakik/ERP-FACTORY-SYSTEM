import { isAngolaTrade, TradeBadges, tradeDescription } from "./AngolaTrade";
// Extracted from ./DaybookCondensedView.tsx: grouping and rows of the condensed Daybook view.
import { ChevronDown, ChevronRight, Eye } from "lucide-react";
import { parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";
import { DaybookRow, Voucher } from "./types";
import type { DaybookTableProps } from "./daybookTableProps";
import { Fragment } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export interface CondensedTypeGroup {
  total: number;
  rows: DaybookRow[];
}

export interface CondensedDateGroup {
  total: number;
  types: Record<string, CondensedTypeGroup>;
}

function condensedRowDate(row: DaybookRow, offloadAlphabetical: boolean): string {
  return offloadAlphabetical
    ? "all-offloads"
    : row._type === "voucher"
      ? row.data.voucherDate
      : row.data.offloadedAt.slice(0, 10);
}

function condensedRowAmount(row: DaybookRow): number {
  return row._type === "voucher"
    ? parseFloat(String(row.data.totalAmount || "0"))
    : parseFloat(String(row.data.itemsTotal || "0"));
}

/** Build date → type → rows structure (preserving date order from visibleRows). */
export function groupCondensedRows(visibleRows: DaybookRow[], offloadAlphabetical: boolean) {
  const dateOrder: string[] = [];
  const dateGroups: Record<string, CondensedDateGroup> = {};

  for (const row of visibleRows) {
    const date = condensedRowDate(row, offloadAlphabetical);
    const type = row._type === "voucher" ? (isAngolaTrade(row.data) ? "Purchase & Sale" : row.data.voucherType) : "Offload";
    const amt = condensedRowAmount(row);

    if (!dateGroups[date]) {
      dateGroups[date] = { total: 0, types: {} };
      dateOrder.push(date);
    }
    dateGroups[date].total += amt;

    if (!dateGroups[date].types[type]) dateGroups[date].types[type] = { total: 0, rows: [] };
    dateGroups[date].types[type].total += amt;
    dateGroups[date].types[type].rows.push(row);
  }
  return { dateOrder, dateGroups };
}

export interface CondensedRowContext {
  offloadAlphabetical: boolean;
  hideAmounts: DaybookTableProps["hideAmounts"];
  expandedCondensedGroups: DaybookTableProps["expandedCondensedGroups"];
  formatDisplayDate: DaybookTableProps["formatDisplayDate"];
  formatAmount: DaybookTableProps["formatAmount"];
  navigate: DaybookTableProps["navigate"];
  accountNameCache: DaybookTableProps["accountNameCache"];
  handleView: DaybookTableProps["handleView"];
  toggle: (key: string) => void;
}

function CondensedViewButton({ onView }: { onView: () => void }) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-6 w-6"
      onClick={(e) => {
        e.stopPropagation();
        onView();
      }}
      title={mt("daybook.view")}
    >
      <Eye className="w-3 h-3" />
    </Button>
  );
}

function CondensedOffloadRow({
  row,
  ctx,
}: {
  row: Extract<DaybookRow, { _type: "offload" }>;
  ctx: CondensedRowContext;
}) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  const o = row.data;
  const desc = [
    o.containerNumber,
    ...(ctx.offloadAlphabetical ? [ctx.formatDisplayDate(parseISO(o.offloadedAt.slice(0, 10)))] : []),
    o.locationName,
    o.suspended ? mt("daybook.suspended") : null,
  ]
    .filter(Boolean)
    .join(" — ");
  return (
    <TableRow className="bg-muted/20">
      <TableCell className="sticky start-0 bg-inherit z-10 ps-16 max-w-0 w-full overflow-hidden">
        <div className="truncate text-sm" title={desc || "—"}>
          {desc || "—"}
        </div>
      </TableCell>
      <TableCell />
      {!ctx.hideAmounts && (
        <TableCell className="text-end">
          <div className="flex items-center justify-end gap-2">
            <span className="text-sm font-mono">{ctx.formatAmount(Number(o.itemsTotal))}</span>
            <CondensedViewButton onView={() => ctx.navigate(`/offloads/${o.id}`)} />
          </div>
        </TableCell>
      )}
    </TableRow>
  );
}

function CondensedVoucherRow({ voucher, ctx }: { voucher: Voucher; ctx: CondensedRowContext }) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  const vDesc =
    (isAngolaTrade(voucher) ? tradeDescription : voucher.description) ||
    (["Payment", "Receipt", "Journal"].includes(voucher.voucherType) && ctx.accountNameCache[voucher.id]
      ? ctx.accountNameCache[voucher.id]
      : null);
  return (
    <TableRow className="bg-muted/20">
      <TableCell className="sticky start-0 bg-inherit z-10 ps-16 max-w-0 w-full overflow-hidden">
        <div className="flex items-center gap-2 min-w-0">
          <div className="truncate text-sm" title={isAngolaTrade(voucher) ? tradeDescription : vDesc || voucher.voucherNumber}>
            {vDesc || voucher.voucherNumber}
          </div>
          {voucher.optional && (
            <Badge
              variant="outline"
              className="text-xs text-muted-foreground shrink-0"
              data-testid={`badge-optional-condensed-${voucher.id}`}
            >
              {mt("daybook.optional")}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell />
      {!ctx.hideAmounts && (
        <TableCell className="text-end">
          <div className="flex items-center justify-end gap-2">
            <span className="text-sm font-mono">
              {voucher.retailTransferId ? "—" : ctx.formatAmount(voucher.totalAmount)}
            </span>
            <CondensedViewButton onView={() => ctx.handleView(voucher)} />
          </div>
        </TableCell>
      )}
    </TableRow>
  );
}

function CondensedTypeRows({
  dateKey,
  type,
  tg,
  ctx,
}: {
  dateKey: string;
  type: string;
  tg: CondensedTypeGroup;
  ctx: CondensedRowContext;
}) {
  const typeKey = `${dateKey}-type-${type}`;
  const isTypeExpanded = ctx.expandedCondensedGroups.has(typeKey);
  const badge =
    type === "Offload"
      ? { className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border" }
      : getVoucherTypeBadge(type);

  return (
    <Fragment>
      <TableRow className="cursor-pointer hover:bg-muted/40" onClick={() => ctx.toggle(typeKey)}>
        <TableCell className="sticky start-0 bg-inherit z-10 ps-10">
          <div className="flex items-center gap-2">
            {isTypeExpanded ? (
              <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0 rtl:-scale-x-100" />
            )}
            {type === "Purchase & Sale" ? <TradeBadges /> : <Badge {...badge}>{type}</Badge>}
          </div>
        </TableCell>
        <TableCell className="text-end text-sm font-mono text-muted-foreground">{tg.rows.length}</TableCell>
        {!ctx.hideAmounts && (
          <TableCell className="text-end font-mono font-medium">{ctx.formatAmount(tg.total)}</TableCell>
        )}
      </TableRow>

      {/* Individual voucher rows */}
      {isTypeExpanded &&
        tg.rows.map((row) =>
          row._type === "offload" ? (
            <CondensedOffloadRow key={`${typeKey}-offload-${row.data.id}`} row={row} ctx={ctx} />
          ) : (
            <CondensedVoucherRow key={`${typeKey}-v-${row.data.id}`} voucher={row.data} ctx={ctx} />
          )
        )}
    </Fragment>
  );
}

export function CondensedDateRows({
  date,
  dg,
  ctx,
}: {
  date: string;
  dg: CondensedDateGroup;
  ctx: CondensedRowContext;
}) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  const dateKey = `date-${date}`;
  const isDateExpanded = ctx.expandedCondensedGroups.has(dateKey);
  const totalCount = Object.values(dg.types).reduce((s, t) => s + t.rows.length, 0);

  return (
    <Fragment>
      {/* Date header row */}
      <TableRow
        className="cursor-pointer bg-muted/30 hover:bg-muted/50 font-semibold"
        onClick={() => ctx.toggle(dateKey)}
      >
        <TableCell className="sticky start-0 bg-inherit z-10 ps-4">
          <div className="flex items-center gap-2">
            {isDateExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0 rtl:-scale-x-100" />
            )}
            <span className="text-sm font-semibold">
              {ctx.offloadAlphabetical ? mt("daybook.allDatesZ") : ctx.formatDisplayDate(parseISO(date))}
            </span>
          </div>
        </TableCell>
        <TableCell className="text-end text-sm font-mono text-muted-foreground">{totalCount}</TableCell>
        {!ctx.hideAmounts && (
          <TableCell className="text-end font-mono font-semibold">{ctx.formatAmount(dg.total)}</TableCell>
        )}
      </TableRow>

      {/* Type rows within date */}
      {isDateExpanded &&
        Object.entries(dg.types).map(([type, tg]) => (
          <CondensedTypeRows key={`${dateKey}-type-${type}`} dateKey={dateKey} type={type} tg={tg} ctx={ctx} />
        ))}
    </Fragment>
  );
}
