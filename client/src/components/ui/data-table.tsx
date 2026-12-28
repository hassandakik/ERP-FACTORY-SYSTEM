import * as React from "react";
import { Loader2 } from "lucide-react";

import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import type { TableDensity } from "@/hooks/use-table-prefs";

import { DirectoryChunks } from "@/components/DirectoryChunks";

import { DataTableCards } from "./data-table-cards";
import { DataTableDesktopRow, DataTableFooter, DataTableStateBody, HeaderCell } from "./data-table-desktop";
import {
  hasComputedTotals,
  nextSort,
  sortRows,
  visibleColumns,
  withComputedTotals,
  type DataTableColumn,
  type DataTableColumnInput,
  type DataTableRowProps,
  type DataTableSort,
} from "./data-table-model";
import { buildRowHandlers } from "./data-table-rows";
import { Table, TableBody, TableHeader, TableRow } from "./table";

export type {
  DataTableAlign,
  DataTableColumn,
  DataTableColumnInput,
  DataTablePhoneRole,
  DataTableSort,
  DataTableSortDirection,
} from "./data-table-model";
import { shellText } from "@/i18n/catalog/shell";

export interface DataTableProps<Row> {
  // Row is inferred from `rows`; columns (and column helpers) are checked against it.
  columns: ReadonlyArray<DataTableColumnInput<NoInfer<Row>>>;
  rows: readonly Row[];
  rowKey: (row: Row, index: number) => React.Key;
  /** Shows the loading state instead of rows. */
  loading?: boolean;
  loadingMessage?: React.ReactNode;
  /** A truthy value shows the error state (`errorMessage`, or the value itself when it is a node). */
  error?: unknown;
  errorMessage?: React.ReactNode;
  emptyMessage?: React.ReactNode;
  /** Makes rows focusable; Enter/Space or a click calls it, arrow keys move between rows. */
  onRowClick?: (row: Row, index: number) => void;
  isRowSelected?: (row: Row) => boolean;
  /** Extra row attributes (data-testid, className, title). */
  rowProps?: (row: Row, index: number) => DataTableRowProps;
  /** Extra content after a row (an expanded detail row on desktop, a section of the card on phones). */
  renderRowDetail?: (row: Row, index: number) => React.ReactNode;
  /** Controlled sort. Pair with `onSortChange`; omit both for uncontrolled sorting from `defaultSort`. */
  sort?: DataTableSort | null;
  onSortChange?: (sort: DataTableSort) => void;
  defaultSort?: DataTableSort | null;
  /** Rows above the column headers (grouped headings). Desktop only. */
  headerRows?: React.ReactNode;
  /** Custom footer rows on desktop; column `footer`s are the portable way to show totals. */
  footerRows?: React.ReactNode;
  /** Rows the column `total`s cover when `rows` is one page of them; `null` hides totals of an incomplete list. */
  totalRows?: readonly NoInfer<Row>[] | null;
  /** Keeps the totals in view at the bottom of the scroll area. On by default for column `total`s. */
  stickyFooter?: boolean;
  /** Shows the column totals even when no row is listed (totals that ignore the filters). */
  footerWhenEmpty?: boolean;
  /** Renders large row sets in viewport-sized chunks on desktop (see DirectoryChunks). Same as `virtualize`. */
  chunked?: boolean;
  /**
   * Windowed rendering on desktop: only the row chunks near the viewport are mounted (DirectoryChunks:
   * native page or table scrolling, variable row heights, a "Show all rows" switch, print renders
   * everything). Left unset it switches on by itself above VIRTUALIZE_ABOVE_ROWS rows when no
   * column merges cells across rows; `false` keeps every row mounted.
   */
  virtualize?: boolean;
  /** `"cards"` (default) restacks rows as cards on phones; `"scroll"` keeps a sideways-scrolling table. */
  mobileLayout?: "cards" | "scroll";
  "data-testid"?: string;
  "aria-label"?: string;
  className?: string;
  wrapperClassName?: string;
  cardsClassName?: string;
  minimumWidth?: string;
  maxHeight?: string;
  stickyFirstColumn?: boolean;
  density?: TableDensity;
  scrollLabel?: string;
  caption?: React.ReactNode;
}

const DEFAULT_LOADING = "Loading…";
const defaultError = () => shellText("shell.couldNotLoadTheData");
const defaultEmpty = () => shellText("shell.noRecordsFound");
/** Row count above which a DataTable windows its rows unless the page says `virtualize={false}`. */
export const VIRTUALIZE_ABOVE_ROWS = 300;

function stateContent(props: {
  loading?: boolean;
  error?: unknown;
  rows: readonly unknown[];
  loadingMessage?: React.ReactNode;
  errorMessage?: React.ReactNode;
  emptyMessage?: React.ReactNode;
}): React.ReactNode {
  if (props.error) {
    const message =
      props.errorMessage ??
      (typeof props.error === "string" || React.isValidElement(props.error)
        ? (props.error as React.ReactNode)
        : defaultError());
    return (
      <span role="alert" className="text-destructive">
        {message}
      </span>
    );
  }
  if (props.loading) {
    return (
      <span role="status" className="inline-flex items-center gap-2">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
        {props.loadingMessage ?? DEFAULT_LOADING}
      </span>
    );
  }
  if (props.rows.length === 0) return props.emptyMessage ?? defaultEmpty();
  return null;
}

/** Loaded without an error, and nothing to list. */
function isEmptyList(props: Pick<DataTableProps<unknown>, "error" | "loading" | "rows">): boolean {
  return !props.error && !props.loading && props.rows.length === 0;
}

/** Controlled or uncontrolled sort state; controlled sorting means the page already orders the rows. */
function useDataTableSort<Row>(
  props: Pick<DataTableProps<Row>, "rows" | "sort" | "onSortChange" | "defaultSort">,
  columns: DataTableColumn<Row>[]
) {
  const { rows, onSortChange, defaultSort = null } = props;
  const [ownSort, setOwnSort] = React.useState<DataTableSort | null>(defaultSort);
  const controlled = props.sort !== undefined;
  const sort = controlled ? props.sort : ownSort;
  const onSort = (columnId: string) => {
    const next = nextSort(sort, columnId);
    if (!controlled) setOwnSort(next);
    onSortChange?.(next);
  };
  // Controlled sorting means the page already orders the rows (often on the server).
  const orderedRows = controlled ? rows : sortRows(rows, columns, sort);
  return { sort, onSort, orderedRows };
}

/** Whether the desktop table windows its rows (see `virtualize`). */
function isWindowed<Row>(props: DataTableProps<Row>, columns: DataTableColumn<Row>[], rowCount: number): boolean {
  // A merged cell cannot span two chunk <tbody>s, so tables with rowSpan columns only window on request.
  return (
    props.virtualize ??
    Boolean(props.chunked || (rowCount > VIRTUALIZE_ABOVE_ROWS && !columns.some((column) => column.rowSpan)))
  );
}

/**
 * The shared data table. Columns are configuration (header, cell, alignment, formatting, width,
 * sorting, footer, phone role); the kit `Table` supplies the scroll region and sticky header on
 * tablet and desktop, and phones get one card per row.
 */
export function DataTable<Row>(props: DataTableProps<Row>) {
  const { rowKey, mobileLayout = "cards", renderRowDetail } = props;
  const plainColumns = visibleColumns(props.columns);
  const isPhone = useErpPhoneLayout();
  const asCards = isPhone && mobileLayout === "cards";
  const computed = props.totalRows !== null && hasComputedTotals(plainColumns);
  const totalLabel = computed ? shellText("shell.total") : undefined;
  // Phone cards name the totals above the list of amounts instead of inside a column.
  const columns = computed
    ? withComputedTotals(plainColumns, props.totalRows ?? props.rows, asCards ? undefined : totalLabel)
    : plainColumns;
  const { sort, onSort, orderedRows } = useDataTableSort(props, columns);
  const handlers = buildRowHandlers(props);
  const state = stateContent(props);
  const showTotals = !state || (Boolean(props.footerWhenEmpty) && isEmptyList(props));

  if (asCards) {
    return (
      <DataTableCards
        columns={columns}
        rows={orderedRows}
        rowKey={rowKey}
        handlers={handlers}
        state={state}
        showTotals={showTotals}
        totalsHeading={totalLabel}
        testId={props["data-testid"]}
        ariaLabel={props["aria-label"]}
        className={props.cardsClassName}
        renderRowDetail={renderRowDetail}
      />
    );
  }

  return <DataTableDesktop {...{ props, columns, rows: orderedRows, handlers, state, showTotals, sort, onSort }} />;
}

/** Grouped headings, then one header cell per column. */
function DataTableHead<Row>({
  columns,
  headerRows,
  sort,
  onSort,
}: {
  columns: DataTableColumn<Row>[];
  headerRows: React.ReactNode;
  sort: DataTableSort | null | undefined;
  onSort: (columnId: string) => void;
}) {
  return (
    <TableHeader>
      {headerRows}
      <TableRow>
        {columns.map((column) => (
          <HeaderCell key={column.id} column={column} sort={sort} onSort={onSort} />
        ))}
      </TableRow>
    </TableHeader>
  );
}

/** The table shown on tablet and desktop (and on phones that scroll sideways). */
function DataTableDesktop<Row>({
  props,
  columns,
  rows,
  handlers,
  state,
  showTotals,
  sort,
  onSort,
}: {
  props: DataTableProps<Row>;
  columns: DataTableColumn<Row>[];
  rows: readonly Row[];
  handlers: ReturnType<typeof buildRowHandlers<Row>>;
  state: React.ReactNode;
  showTotals: boolean;
  sort: DataTableSort | null | undefined;
  onSort: (columnId: string) => void;
}) {
  const { rowKey, renderRowDetail, headerRows, footerRows } = props;
  const renderRow = (row: Row, index: number) => (
    <DataTableDesktopRow
      key={rowKey(row, index)}
      columns={columns}
      row={row}
      index={index}
      handlers={handlers}
      detail={renderRowDetail?.(row, index)}
    />
  );
  const hasColumnFooter = columns.some((column) => column.footer != null);
  return (
    <Table
      data-testid={props["data-testid"]}
      aria-label={props["aria-label"]}
      data-data-table="table"
      className={props.className}
      wrapperClassName={props.wrapperClassName}
      minimumWidth={props.minimumWidth}
      maxHeight={props.maxHeight}
      stickyFirstColumn={props.stickyFirstColumn}
      density={props.density}
      scrollLabel={props.scrollLabel}
      mobileLayout="scroll"
    >
      {props.caption ? <caption className="sr-only">{props.caption}</caption> : null}
      <DataTableHead columns={columns} headerRows={headerRows} sort={sort} onSort={onSort} />
      {state ? (
        <DataTableStateBody colSpan={columns.length} state={state} />
      ) : isWindowed(props, columns, rows.length) ? (
        <DirectoryChunks
          table
          columns={columns.length}
          count={rows.length}
          render={(start, end) => rows.slice(start, end).map((row, offset) => renderRow(row, start + offset))}
        />
      ) : (
        <TableBody>{rows.map(renderRow)}</TableBody>
      )}
      {hasColumnFooter || footerRows ? (
        <DataTableFooter
          columns={columns}
          showColumnFooter={hasColumnFooter && showTotals}
          footerRows={footerRows}
          sticky={props.stickyFooter ?? hasComputedTotals(columns)}
        />
      ) : null}
    </Table>
  );
}
