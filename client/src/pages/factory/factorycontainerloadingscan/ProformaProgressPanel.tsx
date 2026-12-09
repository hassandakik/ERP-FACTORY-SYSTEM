/**
 * Right-hand comparison panel of the container loading scan page. A linked
 * proforma stays reusable and non-blocking, while the table still compares the
 * current loading against the proforma quantities for operational visibility.
 */
import { Layers3, PackageCheck, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { formatNumber } from "../customerLoadingFormat";
import type { ProformaLineStatus, ProformaProgressLine } from "@/lib/proformaCapacity";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";
import { STATUS_ORDER, BADGE_BASE, StatusBadge } from "./ProformaProgressPanelStatusBadge";

function progressRowClass(status: ProformaLineStatus) {
  if (status === "fulfilled") return "bg-green-50/70 dark:bg-green-950/25";
  if (status === "overloaded") return "bg-orange-50/70 dark:bg-orange-950/20";
  if (status === "short") return "bg-yellow-50/70 dark:bg-yellow-950/20";
  if (status === "none") return "bg-red-50/70 dark:bg-red-950/20";
  return "";
}

function remainingTextClass(status: ProformaLineStatus) {
  if (status === "none") return "font-semibold text-red-600 dark:text-red-400";
  if (status === "short") return "font-semibold text-yellow-700 dark:text-yellow-300";
  return "text-muted-foreground";
}

function StockCell({ model, line }: { model: FactoryContainerLoadingScanModel; line: ProformaProgressLine }) {
  const inStock = model.stockCounts[line.articleCode] ?? null;
  if (inStock === null) return <span className="text-muted-foreground">—</span>;

  const needsMore = line.status === "short" || line.status === "none";
  const shortage = needsMore && inStock < line.remaining;
  const listParams = new URLSearchParams({
    articleCode: line.articleCode,
    productName: line.productName,
    back: window.location.pathname + window.location.search,
  });

  if (model.stockLocationId) listParams.set("locationId", String(model.stockLocationId));

  return (
    <button
      className={`cursor-pointer rounded px-0.5 underline underline-offset-2 hover-elevate ${
        shortage ? "font-semibold text-amber-600 dark:text-amber-400" : "text-muted-foreground"
      }`}
      onClick={() => model.navigate(`/factory/stock-bale-list?${listParams}`)}
      data-testid={`button-stock-detail-${line.articleCode}`}
    >
      {formatNumber(inStock)}
    </button>
  );
}

type ComparisonRow =
  | { kind: "line"; key: string; line: ProformaProgressLine }
  | { kind: "heading"; key: string }
  | { kind: "extra"; key: string; code: string };

const muted = "text-muted-foreground";
const dash = "—";

function comparisonColumns(model: FactoryContainerLoadingScanModel): DataTableColumn<ComparisonRow>[] {
  const { loadedByArticle, groupedBalesMap } = model;
  // The heading row spans the table; its other cells are omitted.
  const skipOnHeading = (row: ComparisonRow) => (row.kind === "heading" ? 0 : 1);
  return [
    {
      id: "article",
      header: model.tr("article"),
      className: (row) =>
        row.kind === "heading"
          ? "py-2 text-xs font-semibold text-muted-foreground"
          : "py-2 font-mono text-xs font-medium",
      cellProps: (row) => (row.kind === "heading" ? { colSpan: 7 } : {}),
      cell: (row) =>
        row.kind === "heading"
          ? model.tr("notOnProformaAllowed")
          : row.kind === "line"
            ? row.line.articleCode
            : row.code,
    },
    {
      id: "product",
      header: model.tr("product"),
      rowSpan: skipOnHeading,
      className: (row) => cn("max-w-[150px] truncate py-2 text-xs", row.kind === "extra" && muted),
      cellProps: (row) => (row.kind === "line" ? { title: row.line.productName } : {}),
      cell: (row) =>
        row.kind === "line"
          ? row.line.productName
          : row.kind === "extra"
            ? groupedBalesMap[row.code]?.baleName || dash
            : null,
    },
    {
      id: "proforma",
      header: model.tr("proforma"),
      align: "end",
      rowSpan: skipOnHeading,
      className: (row) => cn("py-2 font-mono text-xs", row.kind === "extra" && muted),
      cell: (row) => (row.kind === "line" ? formatNumber(row.line.quantity) : dash),
    },
    {
      id: "loaded",
      header: model.tr("loadedKpi"),
      align: "end",
      rowSpan: skipOnHeading,
      className: "py-2 font-mono text-xs",
      cell: (row) =>
        row.kind === "line"
          ? formatNumber(row.line.totalLoaded)
          : row.kind === "extra"
            ? formatNumber(loadedByArticle[row.code])
            : null,
    },
    {
      id: "remaining",
      header: model.tr("remaining"),
      align: "end",
      rowSpan: skipOnHeading,
      className: (row) =>
        cn("py-2 font-mono text-xs", row.kind === "line" ? remainingTextClass(row.line.status) : muted),
      cell: (row) => (row.kind === "line" ? formatNumber(row.line.remaining) : dash),
    },
    {
      id: "status",
      header: model.tr("status"),
      rowSpan: skipOnHeading,
      className: "py-2",
      cell: (row) =>
        row.kind === "line" ? (
          <StatusBadge status={row.line.status} model={model} />
        ) : (
          <Badge variant="outline" className={`${BADGE_BASE} text-muted-foreground`}>
            {model.tr("notOnProforma")}
          </Badge>
        ),
    },
    {
      id: "stock",
      header: model.tr("stock"),
      align: "end",
      rowSpan: skipOnHeading,
      className: (row) => cn("py-2 font-mono text-xs", row.kind === "extra" && muted),
      cellProps: (row) => (row.kind === "line" ? { "data-testid": `text-stock-${row.line.articleCode}` } : {}),
      cell: (row) => (row.kind === "line" ? <StockCell model={model} line={row.line} /> : dash),
    },
  ];
}

function ComparisonTable({ model }: { model: FactoryContainerLoadingScanModel }) {
  const { extraArticles, proformaProgress } = model;
  const sortedProgress = [...proformaProgress].sort(
    (a, b) => (STATUS_ORDER[a.status] ?? 4) - (STATUS_ORDER[b.status] ?? 4)
  );
  const rows: ComparisonRow[] = [
    ...sortedProgress.map((line) => ({ kind: "line" as const, key: `line-${line.id}`, line })),
    ...(extraArticles.length > 0 ? [{ kind: "heading" as const, key: "extra-heading" }] : []),
    ...extraArticles.map((code) => ({ kind: "extra" as const, key: `extra-${code}`, code })),
  ];

  return (
    <div className="border-t">
      <DataTable
        maxHeight="360px"
        wrapperClassName="rounded-none border-0"
        columns={comparisonColumns(model)}
        rows={rows}
        rowKey={(row) => row.key}
        rowProps={(row) =>
          row.kind === "line"
            ? {
                className: `${progressRowClass(row.line.status)} border-border/60`,
                "data-testid": `row-progress-${row.line.articleCode}`,
              }
            : row.kind === "heading"
              ? { className: "bg-muted/40", "data-testid": "row-extra-articles-heading" }
              : { className: "bg-muted/15", "data-testid": `row-extra-${row.code}` }
        }
      />
    </div>
  );
}

function LoadedBalesSummary({ model }: { model: FactoryContainerLoadingScanModel }) {
  if (model.orderedGroups.length === 0) return null;

  return (
    <div className="border-t px-4 py-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {model.tr("loadedByArticle")}
      </p>
      <DataTable
        maxHeight="190px"
        wrapperClassName="rounded-xl"
        columns={[
          {
            id: "article",
            header: model.tr("article"),
            className: "font-mono text-xs",
            cell: (group) => group.articleCode,
          },
          {
            id: "product",
            header: model.tr("product"),
            className: "max-w-[150px] truncate text-xs",
            cell: (group) => group.baleName,
          },
          {
            id: "qty",
            header: model.tr("qty"),
            align: "end",
            className: "font-mono text-xs",
            cell: (group) => group.bales.length,
          },
          {
            id: "weight",
            header: model.tr("weight"),
            align: "end",
            className: "font-mono text-xs",
            cell: (group) => `${formatNumber(group.totalWeight, 2)} ${model.tr("kgUnit")}`,
          },
        ]}
        rows={model.orderedGroups}
        rowKey={(group) => group.articleCode}
        rowProps={(group) => ({ "data-testid": `row-loaded-summary-${group.articleCode}` })}
      />
    </div>
  );
}

function OrderSummaryCard({ model }: { model: FactoryContainerLoadingScanModel }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-background/90 shadow-xs">
      <div className="border-b px-4 py-3 sm:px-5">
        <h3 className="text-sm font-semibold sm:text-base">{model.tr("orderSummary")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{model.tr("notLinkedProforma")}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 p-4">
        <div className="rounded-xl border bg-muted/20 p-3 text-center">
          <PackageCheck className="mx-auto mb-1.5 h-4 w-4 text-muted-foreground" />
          <div className="font-mono text-base font-semibold" data-testid="text-total-bales">
            {model.bales.length}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("bales")}</div>
        </div>
        <div className="rounded-xl border bg-muted/20 p-3 text-center">
          <Scale className="mx-auto mb-1.5 h-4 w-4 text-muted-foreground" />
          <div className="font-mono text-base font-semibold" data-testid="text-total-weight">
            {formatNumber(model.totalWeight, 2)}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("kgUnit")}</div>
        </div>
        <div className="rounded-xl border bg-muted/20 p-3 text-center">
          <Layers3 className="mx-auto mb-1.5 h-4 w-4 text-muted-foreground" />
          <div className="font-mono text-base font-semibold" data-testid="text-article-groups">
            {Object.keys(model.groupedBalesMap).length}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("articles")}</div>
        </div>
      </div>
    </div>
  );
}

export function ProformaProgressPanel({ model }: { model: FactoryContainerLoadingScanModel }) {
  const { orderId, linkedProforma, proformaProgress, bales, totalWeight } = model;
  if (!orderId) return null;
  if (!linkedProforma) return <OrderSummaryCard model={model} />;

  const requestedQty = proformaProgress.reduce((sum, line) => sum + Number(line.quantity || 0), 0);
  const loadedTowardTarget = proformaProgress.reduce(
    (sum, line) => sum + Math.min(Number(line.totalLoaded || 0), Number(line.quantity || 0)),
    0
  );
  const progressPercent = requestedQty > 0 ? Math.min(100, Math.round((loadedTowardTarget / requestedQty) * 100)) : 0;

  return (
    <div className="overflow-hidden rounded-2xl border bg-background/90 shadow-xs" data-testid="card-proforma-progress">
      <div className="px-4 py-3 sm:px-5 sm:py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-sm font-semibold sm:text-base">{linkedProforma.name}</h3>
              <Badge variant="secondary" className="shrink-0 rounded-md" data-testid="badge-proforma-progress">
                {model.tr("reusable")}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{model.tr("currentLoadingProgress")}</p>
          </div>
          <div className="font-mono text-lg font-semibold">{progressPercent}%</div>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progressPercent}%` }}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            aria-label={`${model.tr("proforma")} ${progressPercent}%`}
          />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl border bg-muted/15 px-2 py-2 text-center">
            <div className="font-mono text-sm font-semibold">{bales.length}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("loadedKpi")}</div>
          </div>
          <div className="rounded-xl border bg-muted/15 px-2 py-2 text-center">
            <div className="font-mono text-sm font-semibold">{formatNumber(model.remainingProformaBales)}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("remainingKpi")}</div>
          </div>
          <div className="rounded-xl border bg-muted/15 px-2 py-2 text-center">
            <div className="font-mono text-sm font-semibold">
              {model.fulfilledCount}/{model.totalLines}
            </div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("linesDone")}</div>
          </div>
        </div>
      </div>

      <ComparisonTable model={model} />
      <LoadedBalesSummary model={model} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground">
        <span>{model.tr("proformaLines", { count: proformaProgress.length })}</span>
        <span className="font-mono">
          {bales.length} {model.tr("balesLower")} · {formatNumber(totalWeight, 2)} {model.tr("kgUnit")}
        </span>
      </div>
    </div>
  );
}
