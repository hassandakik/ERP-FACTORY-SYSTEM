import { formatUsd } from "@/lib/moneyDisplay";
/**
 * Expanded price-lines section of a proforma card: the sortable lines table
 * with inline quantity editing, the per-line edit/delete actions, and the
 * totals footer (plus loading / error / empty states).
 *
 * Extracted from FactoryProformas.tsx during the P1 god-file split. Purely
 * presentational — queries and mutations are owned by the page model.
 */

import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Pencil, Plus, Trash2, Package } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { effectivePricePerBale } from "./utils";
import { useReadOnlyProformaLineColumnRules } from "./proformaReadColumnRules";
import type { ProformaLine } from "./types";
import { ghostIcon, SrTableHead } from "@/pages/factory/shared/proformaA11y";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

interface ProformaLinesTableProps {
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
      {rules.noMatches && (
        <p className="p-3 text-center text-sm text-muted-foreground">{t("factory-sales.noPriceLinesMatch")}</p>
      )}
      <Table
        mobileLayout="cards"
        wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto max-sm:max-h-none max-sm:overflow-visible"
      >
        <TableHeader className="sticky top-0 z-30 bg-violet-50 dark:bg-[hsl(var(--factory-hue)_37%_17%)]">
          <TableRow className="border-b border-violet-500/20">
            <TableHead className="text-[11px] uppercase tracking-wider text-violet-800 dark:text-violet-200 font-bold">
              {t("factory-sales.articleCode")}
            </TableHead>
            <TableHead className="text-xs uppercase tracking-wide text-muted-foreground font-medium">
              {t("factory-sales.productName")}
            </TableHead>
            <TableHead className="text-end text-xs uppercase tracking-wide text-muted-foreground font-medium">
              {t("factory-sales.qty")}
            </TableHead>
            <TableHead className="text-end text-xs uppercase tracking-wide text-muted-foreground font-medium">
              <FactorySalesMessage k="factory-sales.kgBale" />
            </TableHead>
            <TableHead className="text-end text-xs uppercase tracking-wide text-muted-foreground font-medium">
              {t("factory-sales.totalKg")}
            </TableHead>
            {!hideProformaPrice && (
              <TableHead className="text-end text-xs uppercase tracking-wide text-muted-foreground font-medium">
                <FactorySalesMessage k="factory-sales.priceBale2" />
              </TableHead>
            )}
            {canEdit && <SrTableHead className="w-[72px]" label={t("factory-sales.actions")} />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((line) => {
            const lineWt = parseFloat(line.weightPerBaleKg || "0");
            const lineTotal = line.quantity * lineWt;
            const isEditingQty = inlineQtyLineId === line.id;
            return (
              <TableRow
                key={line.id}
                className="even:bg-muted/20 hover:bg-violet-500/[0.06] dark:hover:bg-violet-400/[0.08]"
                data-testid={`row-line-${line.id}`}
              >
                <TableCell
                  className="py-3 font-mono text-xs text-muted-foreground"
                  data-testid={`text-article-code-${line.id}`}
                >
                  {line.articleCode}
                </TableCell>
                <TableCell className="py-3 text-sm font-semibold" data-testid={`text-product-name-${line.id}`}>
                  {line.productName}
                </TableCell>
                <TableCell className="py-3 text-end font-mono tabular-nums" data-testid={`text-quantity-${line.id}`}>
                  {canEdit && isEditingQty ? (
                    <NumericInput
                      min="1"
                      className="w-20 h-7 text-end font-mono text-sm ms-auto"
                      value={inlineQtyValue}
                      onChange={(e) => onInlineQtyValueChange(e.target.value)}
                      onBlur={() => onCommitInlineQty(line.id)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
                        if (e.key === "Enter") onCommitInlineQty(line.id);
                        if (e.key === "Escape") onInlineQtyCancel();
                      }}
                      autoFocus
                      data-testid={`input-inline-qty-${line.id}`}
                    />
                  ) : canEdit ? (
                    <button
                      className="font-mono hover:underline hover:text-primary cursor-pointer w-full text-end"
                      title={t("factory-sales.clickToEditQuantity")}
                      onClick={() => onInlineQtyEdit(line.id, line.quantity)}
                      data-testid={`button-inline-qty-${line.id}`}
                    >
                      {line.quantity}
                    </button>
                  ) : (
                    <span className="font-mono">{line.quantity}</span>
                  )}
                </TableCell>
                <TableCell
                  className="py-3 text-end font-mono text-sm tabular-nums text-muted-foreground"
                  data-testid={`text-kg-bale-${line.id}`}
                >
                  {lineWt % 1 === 0 ? lineWt.toLocaleString() : lineWt.toFixed(2)}
                </TableCell>
                <TableCell
                  className="text-end font-mono text-sm text-muted-foreground py-2.5"
                  data-testid={`text-total-kg-${line.id}`}
                >
                  {lineTotal > 0 ? (lineTotal % 1 === 0 ? lineTotal.toLocaleString() : lineTotal.toFixed(1)) : "—"}
                </TableCell>
                {!hideProformaPrice && (
                  <TableCell
                    className="py-3 text-end font-mono font-semibold tabular-nums"
                    data-testid={`text-price-${line.id}`}
                  >
                    {formatAmount(effectivePricePerBale(line))}
                    {line.pricingMode === "per_kg" && line.pricePerKg && (
                      <div className="text-[11px] text-muted-foreground font-normal">
                        {formatUsd(parseFloat(line.pricePerKg))}/kg
                      </div>
                    )}
                  </TableCell>
                )}
                {canEdit && (
                  <TableCell className="py-3">
                    <div className="flex items-center gap-0.5 justify-end">
                      <Button
                        {...ghostIcon(t("factory-sales.edit"))}
                        className="h-7 w-7"
                        onClick={() => onEditLine(line)}
                        data-testid={`button-edit-line-${line.id}`}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        {...ghostIcon(t("factory-sales.delete"))}
                        className="h-7 w-7"
                        onClick={() => onDeleteLine(line)}
                        disabled={deleteLinePending}
                        data-testid={`button-delete-line-${line.id}`}
                      >
                        <Trash2 className="h-3 w-3 text-destructive/70" />
                      </Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {/* Summary footer */}
      <div className="flex flex-wrap items-center gap-6 border-t border-violet-500/15 bg-blue-500/[0.07] px-5 py-3.5 text-sm">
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
