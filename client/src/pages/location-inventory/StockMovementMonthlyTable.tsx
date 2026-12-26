// Extracted from ./StockMovementDialog.tsx to keep that module under the source-size cap.
import { MovementSalesCells } from "./stockMovementPresentation";
import { ChevronRight, Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStockMovementDialogState } from "./useStockMovementDialogState";
import { activationProps } from "@/lib/keyboardActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function StockMovementMonthlyTable({
  closingNumberCell,
  fmtA,
  fmtN,
  formatAmount,
  inNumberCell,
  isAllTime,
  mobileCardsSecondary,
  mutedNumberCell,
  outNumberCell,
  setDrillMonth,
  smRowsWithYear,
  stockMovementData,
}: Pick<
  ReturnType<typeof useStockMovementDialogState>,
  | "closingNumberCell"
  | "fmtA"
  | "fmtN"
  | "formatAmount"
  | "inNumberCell"
  | "isAllTime"
  | "mobileCardsSecondary"
  | "mutedNumberCell"
  | "outNumberCell"
  | "setDrillMonth"
  | "smRowsWithYear"
  | "stockMovementData"
>) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const fmtQ = (value: unknown) => fmtN(value, Number.isInteger(Number(value)) ? 0 : 3);
  const fmtR = (value: unknown) => fmtN(value, 2);
  const fmtV = (value: unknown) => fmtA(value);
  return (
    <MobileCardsTable
      {...mobileCardsSecondary.tableProps}
      className="w-full border-separate border-spacing-0 text-sm"
      style={{ minWidth: 1180 }}
    >
      <StockMovementMonthlyHeader />
      <tbody>
        {smRowsWithYear.length === 0 && <EmptyMovementRow isAllTime={isAllTime} />}

        {smRowsWithYear.map((m) => {
          return (
            <tr
              key={`${m.year}-${m.month}`}
              data-testid={`row-sm-month-${m.month}`}
              className="group cursor-pointer bg-background transition-colors hover:bg-muted/30"
              {...activationProps(() => setDrillMonth({ year: m.year, month: m.month, monthName: m.monthName }), {
                role: null,
              })}
            >
              <td className="border-e border-t border-border/40 px-5 py-4 font-semibold whitespace-nowrap">
                <span className="flex items-center justify-between gap-3">
                  <span>{m.monthName}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground/70 rtl:-scale-x-100" />
                </span>
              </td>
              <td className={cn(mutedNumberCell, "border-t border-border/40")}>{fmtQ(m.openingQty)}</td>
              <td className={cn(mutedNumberCell, "border-t border-border/40")}>{fmtR(m.openingRate)}</td>
              <td className={cn(mutedNumberCell, "border-e border-t border-border/40")}>{fmtV(m.openingValue)}</td>
              <td className={cn(inNumberCell, "border-t border-border/40")}>{fmtQ(m.inwardQty)}</td>
              <td className={cn(inNumberCell, "border-t border-border/40")}>{fmtR(m.inwardRate)}</td>
              <td className={cn(inNumberCell, "border-e border-t border-border/40")}>{fmtV(m.inwardValue)}</td>
              <MovementSalesCells
                movement={m}
                cellClass={cn(outNumberCell, "border-t border-border/40")}
                borderClass="border-e"
                fmtQty={fmtQ}
                fmtRate={fmtR}
                fmtValue={fmtV}
                zeroValue={formatAmount(0)}
              />
              <td className={cn(closingNumberCell, "border-t border-border/40")}>{fmtQ(m.closingQty)}</td>
              <td className={cn(closingNumberCell, "border-t border-border/40")}>{fmtR(m.closingRate)}</td>
              <td className={cn(closingNumberCell, "border-t border-border/40")}>{fmtV(m.closingValue)}</td>
            </tr>
          );
        })}

        {smRowsWithYear.length > 0 &&
          stockMovementData?.grandTotal &&
          (() => {
            const gt = stockMovementData.grandTotal;
            const inRate = gt.inwardQty > 0 ? gt.inwardValue / gt.inwardQty : 0;
            const clsRate = gt.closingQty > 0 ? gt.closingValue / gt.closingQty : 0;
            const fmtQ = (n: number) =>
              n === 0 ? (
                <span className="text-muted-foreground/35">—</span>
              ) : (
                <>{formatNumber(n, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</>
              );
            const fmtR = (n: number) =>
              n === 0 ? (
                <span className="text-muted-foreground/35">—</span>
              ) : (
                <>{formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
              );
            const fmtV = (n: number) =>
              n === 0 ? <span className="text-muted-foreground/35">—</span> : <>{formatAmount(n)}</>;

            return (
              <tr className="sticky bottom-0 z-10 bg-card/95 font-semibold shadow-[0_-1px_0_0_hsl(var(--border))] backdrop-blur-sm">
                <td className="border-e border-border/50 px-5 py-4 text-sm">{t("location-inventory.total")}</td>
                <td className={mutedNumberCell}>{fmtQ(smRowsWithYear[0]?.openingQty ?? 0)}</td>
                <td className={mutedNumberCell}>{fmtR(smRowsWithYear[0]?.openingRate ?? 0)}</td>
                <td className={cn(mutedNumberCell, "border-e border-border/50")}>
                  {fmtV(smRowsWithYear[0]?.openingValue ?? 0)}
                </td>
                <td className={inNumberCell}>{fmtQ(gt.inwardQty)}</td>
                <td className={inNumberCell}>{fmtR(inRate)}</td>
                <td className={cn(inNumberCell, "border-e border-border/50")}>{fmtV(gt.inwardValue)}</td>
                <MovementSalesCells
                  movement={gt}
                  cellClass={outNumberCell}
                  borderClass="border-e border-border/50"
                  fmtQty={fmtQ}
                  fmtRate={fmtR}
                  fmtValue={fmtV}
                  zeroValue={formatAmount(0)}
                />
                <td className={closingNumberCell}>{fmtQ(gt.closingQty)}</td>
                <td className={closingNumberCell}>{fmtR(clsRate)}</td>
                <td className={closingNumberCell}>{fmtV(gt.closingValue)}</td>
              </tr>
            );
          })()}
      </tbody>
    </MobileCardsTable>
  );
}

function EmptyMovementRow({ isAllTime }: { isAllTime: boolean }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <tr>
      <td colSpan={13} className="px-6 py-20 text-center">
        <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
            <Package className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="font-medium text-foreground">{t("location-inventory.noStockMovementFor")}</p>
          <p className="text-xs text-muted-foreground">
            {isAllTime ? t("location-inventory.monthsWithNoStock") : t("location-inventory.tryAnotherPeriodTo")}
          </p>
        </div>
      </td>
    </tr>
  );
}

function StockMovementMonthlyHeader() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <thead className="sticky top-0 z-20 shadow-[0_1px_0_0_hsl(var(--border))]">
      <tr className="bg-muted/95 backdrop-blur-sm">
        <th
          rowSpan={2}
          className="w-36 border-e border-border/50 px-5 py-3 text-start align-bottom text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {t("location-inventory.month")}
        </th>
        <th
          colSpan={3}
          className="border-e border-border/50 bg-muted/35 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {t("location-inventory.opening")}
        </th>
        <th
          colSpan={3}
          className="border-e border-border/50 bg-success-soft px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-success-soft-foreground"
        >
          {t("location-inventory.stockIn")}
        </th>
        <th
          colSpan={3}
          className="border-e border-border/50 bg-destructive-soft px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-destructive-soft-foreground"
        >
          {t("location-inventory.stockOutSales")}
        </th>
        <th
          colSpan={3}
          className="bg-blue-500/6 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400"
        >
          {t("location-inventory.closing")}
        </th>
      </tr>
      <tr className="bg-muted/95 text-[11px] backdrop-blur-sm">
        {[
          t("location-inventory.qty"),
          t("location-inventory.rate"),
          t("location-inventory.value"),
          t("location-inventory.qty"),
          t("location-inventory.rate"),
          t("location-inventory.value"),
          t("location-inventory.qty"),
          t("location-inventory.rate"),
          t("location-inventory.value"),
          t("location-inventory.qty"),
          t("location-inventory.rate"),
          t("location-inventory.value"),
        ].map((h, i) => (
          <th
            key={`${h}-${i}`}
            className={cn(
              "min-w-[86px] whitespace-nowrap px-4 py-2.5 text-end font-medium",
              i < 3
                ? "bg-muted/20 text-muted-foreground"
                : i < 6
                  ? "bg-emerald-500/[0.035] text-success-soft-foreground"
                  : i < 9
                    ? "bg-rose-500/[0.035] text-destructive-soft-foreground"
                    : "bg-blue-500/[0.035] text-blue-600 dark:text-blue-400",
              i === 2 || i === 5 || i === 8 ? "border-e border-border/50" : ""
            )}
          >
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}
