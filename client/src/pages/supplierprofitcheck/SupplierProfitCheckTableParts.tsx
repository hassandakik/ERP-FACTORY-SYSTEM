import { formatFixed } from "@/lib/format";
// Extracted from ./SupplierProfitCheckTable.tsx
import { useEffect, useRef, useState } from "react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { NumericInput } from "@/components/ui/numeric-input";
import { ProfitCell } from "./components/ProfitCell";
import { StatusBadge } from "./components/StatusBadge";
import { QuantityInput } from "./SupplierProfitCheckTableQuantity";
import type { ComputedRow } from "./types";
import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";
import { ErpMobileRecordCard, type ErpMobileRecordField } from "@/components/ui/erp-mobile-records";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog, supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";

export type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

/**
 * Keep the typed price local until editing finishes. Profit Check filters on
 * calculated status, so applying the first digit immediately can remove the
 * entire row from the "No Data" view before the user finishes typing.
 * Blur (including Arrow navigation and Enter) commits the complete value.
 */
function CommittedPriceInput({
  value,
  onCommit,
  model,
  navigationAttr,
  placeholder,
  className,
  testId,
}: {
  value: string;
  onCommit: (value: string) => void;
  model: ProfitModel;
  navigationAttr: "data-avg-input" | "data-po-input";
  placeholder: string;
  className: string;
  testId: string;
}) {
  const [draft, setDraft] = useState(value);
  const isEditing = useRef(false);

  useEffect(() => {
    if (!isEditing.current) setDraft(value);
  }, [value]);

  return (
    <NumericInput
      min="0"
      step="0.01"
      placeholder={placeholder}
      value={draft}
      onFocus={() => {
        isEditing.current = true;
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        isEditing.current = false;
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else {
          model.handleArrowNav(event, navigationAttr);
        }
      }}
      className={className}
      data-testid={testId}
      {...{ [navigationAttr]: "true" }}
    />
  );
}

/** Selling price: the location-group price, or the average sell price with a manual override input. */
export function AverageSellValue({ row, model }: { row: ComputedRow; model: ProfitModel }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  if (row.unresolved) {
    return (
      <span className="text-[11px] text-warning-soft-foreground font-medium">
        {t("supplierprofitcheck.linkItemFirst")}
      </span>
    );
  }
  if (model.sellPriceSource === "location_group") {
    return (
      <div className="text-end">
        {row.groupSellingPrice != null ? (
          <span className="font-mono text-sm">{formatDisplayUsd(row.groupSellingPrice, 2)}</span>
        ) : (
          <span className="text-[11px] text-warning-soft-foreground font-medium">
            {t("supplierprofitcheck.noPrice")}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className="text-[11px] text-muted-foreground">{t("supplierprofitcheck.usdInput")}</span>
      <CommittedPriceInput
        value={model.manualAvgPrices[row.stockItemId] ?? ""}
        onCommit={(value) => model.handleManualAvgChange(row.stockItemId, value)}
        model={model}
        navigationAttr="data-avg-input"
        placeholder={row.avgSellingPrice != null ? formatFixed(row.avgSellingPrice) : "—"}
        className="h-7 w-20 text-end text-xs px-1.5 font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        testId={`input-manual-avg-price-${row.stockItemId}`}
      />
      {row.avgSellingPrice != null && (
        <span className="text-[11px] text-muted-foreground leading-tight">
          {tNode("supplierprofitcheck.auto", { avgSellingPrice: formatDisplayUsd(row.avgSellingPrice, 2) })}
        </span>
      )}
    </div>
  );
}

/** Dubai (PO) price with its manual override input; unresolved rows show the proforma price. */
export function DubaiPriceValue({ row, model }: { row: ComputedRow; model: ProfitModel }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  if (row.unresolved) {
    return row.poPrice != null ? (
      <div className="flex flex-col items-end gap-0.5">
        <span className="font-mono text-sm text-warning-soft-foreground">{formatDisplayUsd(row.poPrice, 2)}</span>
        <span className="text-[11px] text-muted-foreground leading-tight">
          {t("supplierprofitcheck.proformaPrice")}
        </span>
      </div>
    ) : (
      <span className="text-muted-foreground text-xs">—</span>
    );
  }
  return (
    <div className="flex flex-col items-end gap-0.5">
      <div className="flex items-center justify-end gap-1">
        <span className="text-muted-foreground text-xs">$</span>
        <CommittedPriceInput
          value={model.manualPoPrices[row.stockItemId] ?? ""}
          onCommit={(value) => model.handleManualPoChange(row.stockItemId, value)}
          model={model}
          navigationAttr="data-po-input"
          placeholder={row.poPrice != null ? formatFixed(row.poPrice) : "—"}
          className="h-7 w-20 text-end text-xs px-1.5 font-mono border-warning-soft-border focus-visible:ring-amber-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          testId={`input-manual-po-price-${row.stockItemId}`}
        />
      </div>
      {row.poPrice != null && (
        <span className="text-[11px] text-muted-foreground leading-tight">
          {tNode("supplierprofitcheck.auto2", { poPrice: formatDisplayUsd(row.poPrice, 2) })}
        </span>
      )}
      {!model.manualPoPrices[row.stockItemId] && row.poPriceSource === "any_po_fallback" && (
        <span className="text-[11px] text-amber-500/80 leading-tight">{t("supplierprofitcheck.anySupplier")}</span>
      )}
    </div>
  );
}
/**
 * Phone card for one item: selling price, Dubai price, landing cost, profit and status up front,
 * the secondary figures (extra/bale, inventory cost, Hassan price/profit, stock, sales, quantity
 * to order) behind "More details". Inputs are the same controlled fields as the table.
 */
export function ProfitCard({ row, model }: { row: ComputedRow; model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const visibility = model.colVisibility;
  const isLosing = row.computedStatus === "losing";
  const { fields, details } = profitCardFields(row, model, formatDisplayUsd);
  return (
    <ErpMobileRecordCard
      data-testid={`row-item-${row.stockItemId}`}
      className={
        row.unresolved ? "border-s-4 border-s-warning" : isLosing ? "border-s-4 border-s-destructive" : undefined
      }
      title={visibility.name ? row.name : row.code}
      subtitle={
        <>
          {visibility.code && <span className="font-mono">{row.code}</span>}
          {row.unresolved && (
            <span className="ms-1 text-warning-soft-foreground">{t("supplierprofitcheck.unresolvedStockCode")}</span>
          )}
        </>
      }
      badges={
        visibility.status &&
        (row.unresolved ? (
          <span className="inline-flex items-center rounded-md border border-warning-soft-border bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-soft-foreground">
            {t("supplierprofitcheck.unresolved")}
          </span>
        ) : (
          <StatusBadge status={row.computedStatus} />
        ))
      }
      fields={fields}
      details={details}
    >
      {visibility.qtyToOrder && (
        <label className="flex items-center justify-between gap-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {t("supplierprofitcheck.qtyToOrder")}
          <QuantityInput row={row} model={model} className="h-10 w-28 text-end font-mono text-sm" />
        </label>
      )}
    </ErpMobileRecordCard>
  );
}
/** Price agreed with the supplier. */
const hassanPriceField = (
  row: ComputedRow,
  formatDisplayUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string
) => ({
  label: supplierprofitcheckText("supplierprofitcheck.hassanPrice"),
  value: row.configPrice > 0 ? formatDisplayUsd(row.configPrice, 2) : "—",
  numeric: true,
});

/** Landing cost, or a dash. */
const landingCostValue = (
  row: ComputedRow,
  formatDisplayUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string
) =>
  row.landingCost != null ? (
    <span className="text-blue-600 dark:text-blue-400 tabular-nums">{formatDisplayUsd(row.landingCost, 2)}</span>
  ) : (
    "—"
  );

function profitCardFields(
  row: ComputedRow,
  model: ProfitModel,
  formatDisplayUsd: ReturnType<typeof useDisplayUsdFormatter>
) {
  const visibility = model.colVisibility;
  const fields: ErpMobileRecordField[] = [];
  const details: ErpMobileRecordField[] = [];
  const resolveLabel = () =>
    model.sellPriceSource === "location_group"
      ? supplierprofitcheckText("supplierprofitcheck.groupSell")
      : supplierprofitcheckText("supplierprofitcheck.sellingPrice");
  if (visibility.avgSell)
    fields.push({
      label: resolveLabel(),
      value: <AverageSellValue row={row} model={model} />,
      className: "[&_input]:h-10 [&_input]:w-full [&_input]:text-sm [&>dd>div]:items-stretch",
    });
  if (visibility.dubaiPrice)
    fields.push({
      label: supplierprofitcheckText("supplierprofitcheck.dubaiPrice"),
      value: <DubaiPriceValue row={row} model={model} />,
      className: "[&_input]:h-10 [&_input]:w-full [&_input]:text-sm [&>dd>div]:items-stretch",
    });
  const resolveValue = () => landingCostValue(row, formatDisplayUsd);
  if (visibility.landingCost)
    fields.push({
      label: supplierprofitcheckText("supplierprofitcheck.landingCost"),
      value: resolveValue(),
      numeric: true,
    });
  if (visibility.costProfit)
    fields.push({
      label: supplierprofitcheckText("supplierprofitcheck.costProfit"),
      value: <ProfitCell value={row.costProfit} pct={row.costProfitPct} />,
    });
  const buildDetailsEntry = () => ({
    label: supplierprofitcheckText("supplierprofitcheck.extraBale"),
    value: model.extraCostPerBale > 0 ? formatDisplayUsd(model.extraCostPerBale, 2) : "—",
    numeric: true,
  });
  if (visibility.extraPerBale) details.push(buildDetailsEntry());
  if (visibility.inventoryAvgCost)
    details.push({
      label: supplierprofitcheckText("supplierprofitcheck.invAvgCost"),
      value: formatDisplayUsd(row.inventoryAvgCost, 2),
      numeric: true,
    });
  const resolveDetailsLabelHassanPrice = () => details.push(hassanPriceField(row, formatDisplayUsd));
  if (visibility.hassanPrice) resolveDetailsLabelHassanPrice();
  const resolvePct = () => (row.configPrice > 0 ? (row.hassanProfit / row.configPrice) * 100 : null);
  if (visibility.hassanProfit)
    details.push({
      label: supplierprofitcheckText("supplierprofitcheck.hassanProfit"),
      value: <ProfitCell value={row.hassanProfit} pct={resolvePct()} />,
    });
  if (visibility.currentStock)
    details.push({
      label: supplierprofitcheckText("supplierprofitcheck.stock"),
      value: row.currentStock > 0 ? row.currentStock.toLocaleString() : "—",
      numeric: true,
    });
  if (visibility.salesQty)
    details.push({
      label: supplierprofitcheckText("supplierprofitcheck.salesQty"),
      value: row.salesQty > 0 ? row.salesQty.toLocaleString("en-US") : "—",
      numeric: true,
    });
  return { fields, details };
}
