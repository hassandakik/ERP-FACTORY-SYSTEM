// Extracted from ./FactoryMonthlyProductionMatrix.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { ArrowDown, ArrowUp, GripVertical, ListOrdered } from "lucide-react";
import { useFactoryMonthlyProductionMatrixState } from "./useFactoryMonthlyProductionMatrixState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

export function FactoryMonthlyProductionMatrixSection({
  byId,
  canReorder,
  columnRulesActive,
  draggingId,
  mhd,
  monthLabel,
  months,
  moveOne,
  openMoveDialog,
  openWorkerBreakdown,
  overallTotal,
  recordChanges,
  reorder,
  rowPositionById,
  rowTotal,
  saving,
  setDraggingId,
  t,
  totals,
  visibleProducts,
}: Pick<
  ReturnType<typeof useFactoryMonthlyProductionMatrixState>,
  | "byId"
  | "canReorder"
  | "draggingId"
  | "mhd"
  | "monthLabel"
  | "months"
  | "moveOne"
  | "openMoveDialog"
  | "openWorkerBreakdown"
  | "overallTotal"
  | "recordChanges"
  | "reorder"
  | "rowPositionById"
  | "rowTotal"
  | "saving"
  | "setDraggingId"
  | "t"
  | "totals"
  | "visibleProducts"
> & { columnRulesActive: boolean }) {
  type Product = (typeof visibleProducts)[number];
  const range = (product: Product) => {
    const values = months.map((month) => byId(product.id, month));
    const min = Math.min(...values);
    const max = Math.max(...values);
    return { min, max, hasRange: values.length > 1 && min !== max };
  };
  const accent = (product: Product, month: string) => {
    const { min, max, hasRange } = range(product);
    const value = byId(product.id, month);
    if (hasRange && value === max) return "bg-success-soft text-success-soft-foreground font-bold";
    if (hasRange && value === min) return "bg-destructive-soft text-destructive-soft-foreground font-bold";
    return "";
  };
  const columns: DataTableColumn<Product>[] = [
    {
      id: "item",
      header: t("monthlyProduction.itemCode"),
      headerClassName: "sticky start-0 z-30 sm:min-w-72 bg-muted p-2",
      className: "sticky start-0 z-10 bg-card p-1.5 group-hover:bg-accent/30",
      cell: (product, index) => (
        <MatrixItemCell
          {...{ canReorder, mhd, moveOne, openMoveDialog, rowPositionById, saving, t, product, index }}
          isLast={index === visibleProducts.length - 1}
          canMove={recordChanges.allowed && !columnRulesActive}
        />
      ),
      footer: t("monthlyProduction.totalProduced"),
      footerClassName: "sticky start-0 bg-muted px-3 py-2",
    },
    ...months.map((month, position): DataTableColumn<Product> => ({
      id: `month-${month}`,
      header: monthLabel(month),
      align: "end",
      headerClassName: "min-w-24 px-3 py-2",
      className: (product) => "px-3 py-2 " + accent(product, month),
      cellProps: (product) => ({
        title: monthLabel(month) + ": " + byId(product.id, month) + " " + t("monthlyProduction.baleUnits"),
      }),
      cell: (product) => (
        <MatrixMonthValue
          {...{ product, month, mhd, monthLabel, openWorkerBreakdown }}
          value={byId(product.id, month)}
        />
      ),
      footer: totals[position]?.toLocaleString(),
      footerClassName: "px-3 py-2",
    })),
    {
      id: "total",
      header: t("monthlyProduction.total"),
      align: "end",
      headerClassName: "sticky end-0 z-30 min-w-24 bg-muted px-3 py-2",
      className: "sticky end-0 z-10 bg-card px-3 py-2 font-semibold group-hover:bg-accent/30",
      cell: (product) => (
        <MatrixRowTotal {...{ product, months, mhd, openWorkerBreakdown }} total={rowTotal(product.id)} />
      ),
      footer: overallTotal.toLocaleString(),
      footerClassName: "sticky end-0 bg-muted px-3 py-2",
    },
  ];
  return (
    <div className="hidden md:block phone-land:hidden">
      <DataTable
        columns={columns}
        rows={visibleProducts}
        rowKey={(product) => product.id}
        rowProps={(product, index) => ({
          draggable: canReorder,
          onDragStart: (event) => {
            if (!canReorder) {
              event.preventDefault();
              return;
            }
            setDraggingId(product.id);
            event.dataTransfer.effectAllowed = "move";
          },
          onDragOver: (event) => {
            if (canReorder) event.preventDefault();
          },
          onDrop: (event) => {
            event.preventDefault();
            if (draggingId != null) void reorder(draggingId, product.id);
            setDraggingId(null);
          },
          onDragEnd: () => setDraggingId(null),
          className:
            "group hover:bg-accent/30 " +
            (draggingId === product.id ? "opacity-50 " : "") +
            (index % 2 ? "bg-muted/20" : ""),
        })}
        emptyMessage={t("monthlyProduction.noMatching")}
        footerWhenEmpty
        stickyFooter
        virtualize={false}
        mobileLayout="scroll"
        maxHeight="calc(100dvh - 280px)"
        className="min-w-max border-separate border-spacing-0"
        wrapperClassName="rounded-xl bg-card"
      />
    </div>
  );
}

type MatrixState = ReturnType<typeof useFactoryMonthlyProductionMatrixState>;
type MatrixProduct = MatrixState["visibleProducts"][number];

function MatrixItemCell({
  canReorder,
  mhd,
  moveOne,
  openMoveDialog,
  rowPositionById,
  saving,
  t,
  product,
  index,
  isLast,
  canMove,
}: Pick<MatrixState, "canReorder" | "mhd" | "moveOne" | "openMoveDialog" | "rowPositionById" | "saving" | "t"> & {
  product: MatrixProduct;
  index: number;
  isLast: boolean;
  canMove: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {renderGripVertical(canReorder)}
      <div className="min-w-0 flex-1">
        <div className="font-medium leading-tight">{mhd.nameFor(product.articleCode, product.name)}</div>
        <div className="text-[11px] text-muted-foreground">
          #{rowPositionById.get(product.id)} · {product.articleCode} · {product.categoryName}
        </div>
      </div>
      {canMove && (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 shrink-0 gap-1 px-2 text-xs"
            disabled={saving}
            onClick={() => openMoveDialog(product.id)}
            aria-label={t("monthlyProduction.moveTo") + ": " + mhd.nameFor(product.articleCode, product.name)}
            data-testid={"move-matrix-item-" + product.id}
          >
            <ListOrdered className="h-3.5 w-3.5" /> {t("monthlyProduction.moveTo")}
          </Button>
          <div className="flex flex-col">
            <button
              type="button"
              aria-label={t("monthlyProduction.moveUp") + ": " + mhd.nameFor(product.articleCode, product.name)}
              disabled={!canReorder || index === 0}
              onClick={() => moveOne(product.id, -1)}
              className="rounded hover:bg-muted disabled:opacity-25"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={t("monthlyProduction.moveDown") + ": " + mhd.nameFor(product.articleCode, product.name)}
              disabled={!canReorder || isLast}
              onClick={() => moveOne(product.id, 1)}
              className="rounded hover:bg-muted disabled:opacity-25"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const DRILLDOWN_CLASS =
  "font-semibold underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function MatrixMonthValue({
  product,
  month,
  value,
  mhd,
  monthLabel,
  openWorkerBreakdown,
}: Pick<MatrixState, "mhd" | "monthLabel" | "openWorkerBreakdown"> & {
  product: MatrixProduct;
  month: string;
  value: number;
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  if (!(value > 0)) return <>{value.toLocaleString()}</>;
  return (
    <button
      type="button"
      className={DRILLDOWN_CLASS}
      onClick={() => openWorkerBreakdown(product.id, [month])}
      title={mt("factory-production.viewProductionByWorker")}
      aria-label={mt("factory-production.viewWorkersWhoProduced", {
        value: String(value),
        nameFor: String(mhd.nameFor(product.articleCode, product.name)),
        monthLabel: String(monthLabel(month)),
      })}
      data-testid={"matrix-worker-drilldown-" + product.id + "-" + month}
    >
      {value.toLocaleString()}
    </button>
  );
}

function MatrixRowTotal({
  product,
  months,
  total,
  mhd,
  openWorkerBreakdown,
}: Pick<MatrixState, "mhd" | "months" | "openWorkerBreakdown"> & { product: MatrixProduct; total: number }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  if (!(total > 0)) return <>{total.toLocaleString()}</>;
  return (
    <button
      type="button"
      className={DRILLDOWN_CLASS}
      onClick={() => openWorkerBreakdown(product.id, months)}
      title={mt("factory-production.viewProductionByWorker2")}
      aria-label={mt("factory-production.viewWorkersWhoProduced2", {
        rowTotal: String(total),
        nameFor: String(mhd.nameFor(product.articleCode, product.name)),
      })}
      data-testid={"matrix-total-drilldown-" + product.id}
    >
      {total.toLocaleString()}
    </button>
  );
}

function renderGripVertical(canReorder: boolean) {
  return (
    <GripVertical
      className={"h-4 w-4 shrink-0 " + (canReorder ? "cursor-grab text-muted-foreground" : "text-muted-foreground/30")}
    />
  );
}
