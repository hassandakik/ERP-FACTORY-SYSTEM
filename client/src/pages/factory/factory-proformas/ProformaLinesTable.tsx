/**
 * Expanded price-lines section of a proforma card: the sortable lines table
 * with inline quantity editing, the per-line edit/delete actions, and the
 * totals footer (plus loading / error / empty states).
 *
 * Extracted from FactoryProformas.tsx during the P1 god-file split. Purely
 * presentational — queries and mutations are owned by the page model.
 */

import { Button } from "@/components/ui/button";
import { Plus, Package } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { useReadOnlyProformaLineColumnRules } from "./proformaReadColumnRules";
import type { ProformaLine } from "./types";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";
import { DataTable } from "@/components/ui/data-table";
import { actionsColumn, nameColumns, priceColumn, quantityColumn, weightColumns } from "./proformaLineColumns";

export interface ProformaLinesTableProps {
  proformaId: number;
  lines: ProformaLine[];
  detailLoading: boolean;
  detailError: boolean;
  onDetailRefetch: () => void;
  canEdit: boolean;
  hideProformaPrice: boolean;
  formatAmount: (amount: number | string | null | undefined) => string;
  inlineQtyLineId: number | null;
  inlineQtyValue: string;
  onInlineQtyValueChange: (value: string) => void;
  onInlineQtyEdit: (lineId: number, currentQuantity: number) => void;
  onInlineQtyCancel: () => void;
  onCommitInlineQty: (lineId: number) => void;
  onEditLine: (line: ProformaLine) => void;
  onDeleteLine: (line: ProformaLine) => void;
  deleteLinePending: boolean;
  totalQty: number;
  totalWeight: number;
  totalAmount: number;
  onAddFirstLine: () => void;
}

export function ProformaLinesTable({
  proformaId,
  lines,
  detailLoading,
  detailError,
  onDetailRefetch,
  canEdit,
  hideProformaPrice,
  formatAmount,
  inlineQtyLineId,
  inlineQtyValue,
  onInlineQtyValueChange,
  onInlineQtyEdit,
  onInlineQtyCancel,
  onCommitInlineQty,
  onEditLine,
  onDeleteLine,
  deleteLinePending,
  totalQty,
  totalWeight,
  totalAmount,
  onAddFirstLine,
}: ProformaLinesTableProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const ordered = [...lines].sort((a, b) =>
    (a.productName || a.articleCode || "").localeCompare(b.productName || b.articleCode || "")
  );
  const rules = useReadOnlyProformaLineColumnRules(ordered, proformaId, !canEdit && !detailLoading && !detailError);
  const shown = canEdit ? ordered : rules.filteredRows;
  if (detailLoading) {
    return (
      <div className="space-y-2 px-4 py-5" data-testid={`loading-proforma-lines-${proformaId}`}>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-3/4" />
      </div>
    );
  }

  if (detailError) {
    return (
      <div className="flex flex-col items-center py-8 text-center" data-testid={`error-proforma-lines-${proformaId}`}>
        <p className="text-sm text-destructive">{t("factory-sales.couldNotLoadProforma")}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={onDetailRefetch}>
          {t("factory-sales.retry")}
        </Button>
      </div>
    );
  }

  if (lines.length === 0) {
    return renderEmptyPriceList(proformaId, canEdit, onAddFirstLine);
  }

  return (
    <div className="bg-card">
      {!canEdit && <div className="px-3 pt-2">{rules.controls}</div>}
      <DataTable
        columns={[
          ...nameColumns(t),
          quantityColumn({
            t,
            canEdit,
            inlineQtyLineId,
            inlineQtyValue,
            onInlineQtyValueChange,
            onInlineQtyEdit,
            onInlineQtyCancel,
            onCommitInlineQty,
          }),
          ...weightColumns(t),
          !hideProformaPrice && priceColumn(formatAmount),
          canEdit && actionsColumn({ t, onEditLine, onDeleteLine, deleteLinePending }),
        ]}
        rows={shown}
        rowKey={(line) => line.id}
        rowProps={(line) => ({
          className: "even:bg-muted/20 hover:bg-brand/[0.06]/[0.08]",
          "data-testid": `row-line-${line.id}`,
        })}
        emptyMessage={t("factory-sales.noPriceLinesMatch")}
        maxHeight="var(--workspace-table-max-height)"
        wrapperClassName="rounded-none border-0"
        className="[&_thead]:bg-brand-soft dark:[&_thead]:bg-[hsl(var(--factory-hue)_37%_17%)]"
      />

      {/* Summary footer */}
      <div className="flex flex-wrap items-center gap-6 border-t border-brand/15 bg-brand/[0.07] px-5 py-3.5 text-sm">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{t("factory-sales.bales2")}</span>
          <span className="font-semibold font-mono" data-testid={`text-total-qty-${proformaId}`}>
            {totalQty.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{t("factory-sales.weight")}</span>
          <KgSection proformaId={proformaId} totalWeight={totalWeight} />
        </div>
        {!hideProformaPrice && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">{t("factory-sales.total")}</span>
            <span className="font-semibold font-mono" data-testid={`text-total-amount-${proformaId}`}>
              {formatAmount(totalAmount)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function KgSection({
  proformaId,
  totalWeight,
}: {
  proformaId: ProformaLinesTableProps["proformaId"];
  totalWeight: ProformaLinesTableProps["totalWeight"];
}) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <span className="font-semibold font-mono" data-testid={`text-total-weight-${proformaId}`}>
      {tNode("factory-sales.kg", {
        totalWeight: formatNumber(totalWeight, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      })}
    </span>
  );
}

function renderEmptyPriceList(proformaId: number, canEdit: boolean, onAddFirstLine: () => void) {
  return (
    <EmptyState
      icon={Package}
      title={factorySalesText("factory-sales.noPriceLinesYet")}
      className="rounded-none border-0 py-10"
      data-testid={`text-no-lines-${proformaId}`}
      action={
        canEdit ? (
          <Button size="sm" variant="outline" className="mt-1" onClick={onAddFirstLine}>
            <Plus className="me-1.5 h-3.5 w-3.5" />
            <FactorySalesMessage k="factory-sales.addFirstItem" />
          </Button>
        ) : undefined
      }
    />
  );
}
