// Extracted from ./StockMovementDialog.tsx
import { formatDatePattern } from "@/lib/format/dates";
import { displayIssuedAmount, MovementSalesCells } from "./stockMovementPresentation";

import { Package } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { cn } from "@/lib/utils";
import { voucherEditPath } from "@/pages/daybook/voucherEditRoute";
import { StockMovementDialogSection, useStockMovementDialogState } from "./useStockMovementDialogState";
import type { StockMovementDrillTx, StockMovementMonth } from "./locationInventoryTypes";
import { StockMovementMonthlyTable } from "./StockMovementMonthlyTable";
import { StockMovementDrillFilters } from "./StockMovementDrillFilters";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";

export function StockMovementDialogContent({
  closingNumberCell,
  drillMonth,
  fmtA,
  fmtN,
  formatAmount,
  inNumberCell,
  isAllTime,
  mobileCards,
  mobileCardsSecondary,
  mutedNumberCell,
  outNumberCell,
  refetchSmDrill,
  refetchStockMovement,
  setDrillMonth,
  smDrillData,
  smDrillRows,
  drillHeaders,
  setDrillHeaders,
  smDrillError,
  smDrillLoading,
  smRowsWithYear,
  stockMovementData,
  stockMovementError,
  stockMovementItem,
  stockMovementLoading,
}: Pick<
  ReturnType<typeof useStockMovementDialogState>,
  | "closingNumberCell"
  | "drillMonth"
  | "fmtA"
  | "fmtN"
  | "formatAmount"
  | "inNumberCell"
  | "isAllTime"
  | "mobileCards"
  | "mobileCardsSecondary"
  | "mutedNumberCell"
  | "outNumberCell"
  | "refetchSmDrill"
  | "refetchStockMovement"
  | "setDrillMonth"
  | "smDrillData"
  | "smDrillRows"
  | "drillHeaders"
  | "setDrillHeaders"
  | "smDrillError"
  | "smDrillLoading"
  | "smRowsWithYear"
  | "stockMovementData"
  | "stockMovementError"
  | "stockMovementItem"
  | "stockMovementLoading"
>) {
  const { t: mt } = useModuleTranslation(locationInventoryCatalog);
  function renderMonthlyView() {
    return stockMovementLoading ? (
      <div className="space-y-3 p-6">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    ) : stockMovementError && !stockMovementData ? (
      <ErrorState
        onAction={() => void refetchStockMovement()}
        actionLabel={mt("location-inventory.tryAgain")}
        className="rounded-none border-0 p-6"
      />
    ) : (
      <StockMovementMonthlyTable
        closingNumberCell={closingNumberCell}
        fmtA={fmtA}
        fmtN={fmtN}
        formatAmount={formatAmount}
        inNumberCell={inNumberCell}
        isAllTime={isAllTime}
        mobileCardsSecondary={mobileCardsSecondary}
        mutedNumberCell={mutedNumberCell}
        outNumberCell={outNumberCell}
        setDrillMonth={setDrillMonth}
        smRowsWithYear={smRowsWithYear}
        stockMovementData={stockMovementData}
      />
    );
  }
  return (
    <div className="h-full overflow-auto rounded-xl border border-border/60 bg-background shadow-xs scrollbar-thin">
      {drillMonth ? (
        smDrillLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <Skeleton key={i} className="h-11 w-full rounded-lg" />
            ))}
          </div>
        ) : smDrillError && !smDrillData ? (
          <ErrorState
            onAction={() => void refetchSmDrill()}
            actionLabel={mt("location-inventory.tryAgain")}
            className="rounded-none border-0 p-6"
          />
        ) : (
          <div className="space-y-2 p-2">
            <StockMovementDrillFilters
              rows={smDrillData?.transactions ?? []}
              encoded={drillHeaders}
              setEncoded={setDrillHeaders}
            />
            <MobileCardsTable
              {...mobileCards.tableProps}
              className="w-full border-separate border-spacing-0 text-sm"
              style={{ minWidth: 1240 }}
            >
              <StockMovementDialogSection />
              <tbody>
                {smDrillRows.length === 0 && <NoTransactionsFoundSection drillMonth={drillMonth} />}

                {smDrillRows.map((txn, idx: number) => {
                  const editUrl = movementEditUrl(txn);

                  const dispDate = (() => {
                    if (txn.isOpeningBalance) return "";
                    try {
                      return formatDatePattern(new Date(txn.date), "dd MMM");
                    } catch {
                      return txn.date || "";
                    }
                  })();

                  return (
                    <tr
                      key={idx}
                      data-testid={`row-drill-txn-${idx}`}
                      className={cn(
                        "group border-b border-border/40 transition-colors hover:bg-muted/30",
                        txn.isOpeningBalance ? "bg-muted/25 font-medium" : "bg-background"
                      )}
                    >
                      <td className="border-e border-border/40 px-4 py-3.5 text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                        {dispDate}
                      </td>
                      <MovementParticulars
                        txn={txn}
                        idx={idx}
                        editUrl={editUrl}
                        locationName={stockMovementItem?.locationName}
                      />
                      <td className="border-e border-border/40 px-4 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                        {txn.vchType}
                      </td>
                      <td className={inNumberCell}>{fmtN(txn.inwardQty, 0)}</td>
                      <td className={inNumberCell}>{fmtA(txn.inwardRate)}</td>
                      <td className={cn(inNumberCell, "border-e border-border/40")}>{fmtA(txn.inwardValue)}</td>
                      <td className={outNumberCell}>{fmtN(txn.outwardQty, 0)}</td>
                      <td className={outNumberCell}>{displayIssuedAmount(txn.outwardRate, txn.saleValue, fmtA)}</td>
                      <td className={cn(outNumberCell, "border-e border-border/40")}>
                        {displayIssuedAmount(txn.outwardValue, txn.saleValue, fmtA)}
                      </td>
                      <td className={closingNumberCell}>{fmtN(txn.closingQty, 0)}</td>
                      <td className={closingNumberCell}>{fmtA(txn.closingRate)}</td>
                      <td className={closingNumberCell}>{fmtA(txn.closingValue)}</td>
                    </tr>
                  );
                })}

                {smDrillData?.totals &&
                  smDrillData.transactions?.length > 0 &&
                  (() => {
                    const t = smDrillData.totals;
                    const lastTxn = smDrillData.transactions[smDrillData.transactions.length - 1];
                    return (
                      <tr className="sticky bottom-0 z-10 bg-card/95 font-semibold shadow-[0_-1px_0_0_hsl(var(--border))] backdrop-blur-sm">
                        <td colSpan={3} className="border-e border-border/50 px-4 py-3.5 text-sm">
                          {mt("location-inventory.total")}
                        </td>
                        <td className={inNumberCell}>{fmtN(t.inwardQty, 0)}</td>
                        <td className={inNumberCell}>{fmtA(t.inwardRate)}</td>
                        <td className={cn(inNumberCell, "border-e border-border/50")}>{fmtA(t.inwardValue)}</td>
                        <MovementSalesCells
                          movement={t}
                          cellClass={outNumberCell}
                          borderClass="border-e border-border/50"
                          fmtQty={fmtN}
                          fmtRate={fmtA}
                          fmtValue={fmtA}
                        />
                        <td className={closingNumberCell}>{fmtN(lastTxn.closingQty, 0)}</td>
                        <td className={closingNumberCell}>{fmtA(lastTxn.closingRate)}</td>
                        <td className={closingNumberCell}>{fmtA(lastTxn.closingValue)}</td>
                      </tr>
                    );
                  })()}
              </tbody>
            </MobileCardsTable>
          </div>
        )
      ) : (
        renderMonthlyView()
      )}
    </div>
  );
}

function NoTransactionsFoundSection({ drillMonth }: { drillMonth: StockMovementMonth }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(locationInventoryCatalog);
  return (
    <tr>
      <td colSpan={12} className="px-6 py-20 text-center">
        <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
            <Package className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="font-medium text-foreground">{mt("location-inventory.noTransactionsFound")}</p>
          <p className="text-xs text-muted-foreground">
            {mtNode("location-inventory.thereAreNoMovements", {
              monthName: drillMonth.monthName,
              year: drillMonth.year,
            })}
          </p>
        </div>
      </td>
    </tr>
  );
}

function MovementParticulars({
  txn,
  idx,
  editUrl,
  locationName,
}: {
  txn: StockMovementDrillTx;
  idx: number;
  editUrl: string | null;
  locationName?: string | null;
}) {
  const { t: mt } = useModuleTranslation(locationInventoryCatalog);
  return (
    <td className="border-e border-border/40 px-4 py-3.5">
      {editUrl ? (
        <button
          onClick={() => {
            window.open(editUrl, "_blank", "noopener,noreferrer");
          }}
          className="max-w-[260px] truncate text-start font-medium text-foreground transition-colors hover:text-primary hover:underline"
          data-testid={`link-drill-particulars-${idx}`}
        >
          {txn.particulars}
        </button>
      ) : (
        <div className="max-w-[260px]">
          <span className="block truncate font-medium text-foreground">{txn.particulars}</span>
          {txn.isOpeningBalance && (
            <span
              className="mt-0.5 block truncate text-[11px] font-normal text-muted-foreground"
              data-testid={`text-opening-balance-location-${idx}`}
            >
              {locationName || mt("location-inventory.allLocations")}
            </span>
          )}
        </div>
      )}
    </td>
  );
}

function movementEditUrl(txn: StockMovementDrillTx) {
  if (txn.isOpeningBalance) return null;
  const type = (txn.vchType || "").toLowerCase();
  if (type === "purchase import") return txn.poId ? `/purchase-orders/${txn.poId}/edit` : null;
  if (!txn.voucherId) return null;
  if (type.includes("pos")) return `/pos/edit/${txn.voucherId}`;
  if (type.startsWith("stock transfer")) return voucherEditPath({ id: txn.voucherId, voucherType: "Stock Transfer" });
  if (type === "sales") return voucherEditPath({ id: txn.voucherId, voucherType: "Sales" });
  if (type === "production" || type === "consumption")
    return voucherEditPath({
      id: txn.voucherId,
      voucherType:
        type === "production"
          ? locationInventoryText("location-inventory.production")
          : locationInventoryText("location-inventory.consumption"),
    });
  return null;
}
