// Extracted from ./StockMovementDialog.tsx to keep that module under the source-size cap.
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  StockMovementDrillResponse,
  StockMovementItem,
  StockMovementMonth,
  StockMovementPeriod,
  StockMovementResponse,
} from "./locationInventoryTypes";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import {
  stockMovementMonthlyContract,
  stockMovementMonthlyKinds,
  stockMovementMonthlyValues,
} from "@shared/stockMovementMonthlyHeaders";
import {
  stockMovementDrillContract,
  stockMovementDrillKinds,
  stockMovementDrillValues,
} from "@shared/stockMovementDrillHeaders";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";

export interface StockMovementDialogProps {
  stockMovementOpen: boolean;
  setStockMovementOpen: (o: boolean) => void;
  stockMovementItem: StockMovementItem | null;
  setStockMovementItem: (item: StockMovementItem | null) => void;
  stockMovementPeriod: StockMovementPeriod;
  setStockMovementPeriod: (period: StockMovementPeriod) => void;
  drillMonth: StockMovementMonth | null;
  setDrillMonth: (month: StockMovementMonth | null) => void;
  formatAmount: (amt: number) => string;
  navigate: (path: string) => void;
}

async function fetchMovementDrill(
  stockMovementItem: StockMovementItem | null,
  drillMonth: StockMovementMonth | null,
  stockMovementPeriod: StockMovementPeriod
): Promise<StockMovementDrillResponse> {
  if (!stockMovementItem || !drillMonth) throw new Error(locationInventoryText("location-inventory.noItemOrMonth"));
  let url = `/api/inventory/movement/drill?stockItemId=${stockMovementItem.stockItemId}&year=${drillMonth.year}&month=${drillMonth.month}`;
  if (stockMovementItem.locationId != null) url += `&locationId=${stockMovementItem.locationId}`;
  if (stockMovementPeriod.fromDate) url += `&startDate=${stockMovementPeriod.fromDate}`;
  if (stockMovementPeriod.toDate) url += `&endDate=${stockMovementPeriod.toDate}`;
  const res = await fetch(url, { credentials: "include" });
  await throwIfResNotOk(res);
  return res.json();
}

const MOVEMENT_EPSILON = 0.000001;

export function useStockMovementDialogState({
  stockMovementOpen,
  setStockMovementOpen,
  stockMovementItem,
  setStockMovementItem,
  stockMovementPeriod,
  setStockMovementPeriod,
  drillMonth,
  setDrillMonth,
  formatAmount,
  navigate,
}: StockMovementDialogProps) {
  const mobileCards = useMobileCardTable();
  const mobileCardsSecondary = useMobileCardTable();
  const [movementHeaders, setMovementHeaders] = useState("");
  const [drillHeaders, setDrillHeaders] = useState("");
  useEffect(() => setMovementHeaders(""), [stockMovementItem?.stockItemId, stockMovementItem?.locationId]);
  useEffect(
    () => setDrillHeaders(""),
    [stockMovementItem?.stockItemId, stockMovementItem?.locationId, drillMonth?.year, drillMonth?.month]
  );
  const toSafeNumber = (value: unknown): number => {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const fmtN = (value: unknown, dec = 2) => {
    const n = toSafeNumber(value);
    return n === 0 ? (
      <span className="text-muted-foreground/35">—</span>
    ) : (
      <>{formatNumber(n, { minimumFractionDigits: dec, maximumFractionDigits: dec })}</>
    );
  };

  const fmtA = (value: unknown) => {
    const n = toSafeNumber(value);
    return n === 0 ? <span className="text-muted-foreground/35">—</span> : <>{formatAmount(n)}</>;
  };
  const {
    data: stockMovementData,
    isLoading: stockMovementLoading,
    isError: stockMovementError,
    refetch: refetchStockMovement,
  } = useQuery<StockMovementResponse>({
    queryKey: stockMovementItem
      ? ["/api/inventory/movement", stockMovementItem.stockItemId, stockMovementItem.locationId, stockMovementPeriod]
      : [],
    enabled: stockMovementOpen && !!stockMovementItem,
    queryFn: async () => {
      if (!stockMovementItem) throw new Error(locationInventoryText("location-inventory.noItem"));
      let url = `/api/inventory/movement?stockItemId=${stockMovementItem.stockItemId}`;
      if (stockMovementItem.locationId != null) url += `&locationId=${stockMovementItem.locationId}`;
      if (stockMovementPeriod?.fromDate) url += `&startDate=${stockMovementPeriod.fromDate}`;
      if (stockMovementPeriod?.toDate) url += `&endDate=${stockMovementPeriod.toDate}`;
      const res = await fetch(url, { credentials: "include" });
      await throwIfResNotOk(res);
      return res.json();
    },
  });
  const {
    data: smDrillData,
    isLoading: smDrillLoading,
    isError: smDrillError,
    refetch: refetchSmDrill,
  } = useQuery<StockMovementDrillResponse>({
    queryKey:
      stockMovementItem && drillMonth
        ? [
            "/api/inventory/movement/drill",
            stockMovementItem.stockItemId,
            stockMovementItem.locationId,
            drillMonth.year,
            drillMonth.month,
            stockMovementPeriod.fromDate,
            stockMovementPeriod.toDate,
          ]
        : [],
    enabled: stockMovementOpen && !!stockMovementItem && !!drillMonth,
    queryFn: () => fetchMovementDrill(stockMovementItem, drillMonth, stockMovementPeriod),
  });

  const monthlyRows = stockMovementData?.months ?? [];
  const isAllTime = stockMovementPeriod.preset === "all_time";
  const scopedRows = isAllTime
    ? monthlyRows.filter((month) => {
        const inwardQty = Math.abs(toSafeNumber(month.inwardQty));
        const outwardQty = Math.abs(toSafeNumber(month.outwardQty));
        const openingQty = toSafeNumber(month.openingQty);
        const closingQty = toSafeNumber(month.closingQty);
        const openingValue = toSafeNumber(month.openingValue);
        const closingValue = toSafeNumber(month.closingValue);

        return (
          inwardQty > MOVEMENT_EPSILON ||
          outwardQty > MOVEMENT_EPSILON ||
          Math.abs(closingQty - openingQty) > MOVEMENT_EPSILON ||
          Math.abs(closingValue - openingValue) > MOVEMENT_EPSILON
        );
      })
    : monthlyRows;
  const smRowsWithYear = useMemo(() => {
    const headers =
      stockMovementMonthlyContract.parse(movementHeaders || undefined) ?? stockMovementMonthlyContract.empty;
    return applyLoadedColumnHeaders(
      scopedRows,
      headers,
      stockMovementMonthlyValues,
      stockMovementMonthlyKinds
    ) as typeof scopedRows;
  }, [movementHeaders, scopedRows]);
  const smDrillRows = useMemo(() => {
    const rows = smDrillData?.transactions ?? [];
    const headers = stockMovementDrillContract.parse(drillHeaders || undefined) ?? stockMovementDrillContract.empty;
    return applyLoadedColumnHeaders(rows, headers, stockMovementDrillValues, stockMovementDrillKinds) as typeof rows;
  }, [drillHeaders, smDrillData?.transactions]);

  const numberCell = "px-4 py-3.5 text-end tabular-nums whitespace-nowrap text-[13px]";
  const mutedNumberCell = cn(numberCell, "text-muted-foreground");
  const inNumberCell = cn(numberCell, "text-success-soft-foreground");
  const outNumberCell = cn(numberCell, "text-destructive-soft-foreground");
  const closingNumberCell = cn(numberCell, "font-semibold text-blue-600 dark:text-blue-400");
  return {
    stockMovementError,
    smDrillError,
    refetchStockMovement,
    refetchSmDrill,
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
    navigate,
    outNumberCell,
    setDrillMonth,
    setStockMovementItem,
    setStockMovementOpen,
    setStockMovementPeriod,
    smDrillData,
    smDrillRows,
    drillHeaders,
    setDrillHeaders,
    smDrillLoading,
    smRowsWithYear,
    smFacetRows: scopedRows,
    movementHeaders,
    setMovementHeaders,
    stockMovementData,
    stockMovementItem,
    stockMovementLoading,
    stockMovementOpen,
    stockMovementPeriod,
  };
}

export function StockMovementDialogSection() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <thead className="sticky top-0 z-20 shadow-[0_1px_0_0_hsl(var(--border))]">
      <tr className="bg-muted/95 backdrop-blur-sm">
        <th
          rowSpan={2}
          className="w-24 border-e border-border/50 px-4 py-3 text-start align-bottom text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {t("location-inventory.date")}
        </th>
        <th
          rowSpan={2}
          className="min-w-[190px] border-e border-border/50 px-4 py-3 text-start align-bottom text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {t("location-inventory.particulars")}
        </th>
        <th
          rowSpan={2}
          className="w-32 border-e border-border/50 px-4 py-3 text-start align-bottom text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {t("location-inventory.vchType")}
        </th>
        <th
          colSpan={3}
          className="border-e border-border/50 bg-success-soft px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-success-soft-foreground"
        >
          {t("location-inventory.inward")}
        </th>
        <th
          colSpan={3}
          className="border-e border-border/50 bg-destructive-soft px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-destructive-soft-foreground"
        >
          {t("location-inventory.outward")}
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
        ].map((h, i) => (
          <th
            key={`${h}-${i}`}
            className={cn(
              "min-w-[92px] whitespace-nowrap px-4 py-2.5 text-end font-medium",
              i < 3
                ? "bg-emerald-500/[0.035] text-success-soft-foreground"
                : i < 6
                  ? "bg-rose-500/[0.035] text-destructive-soft-foreground"
                  : "bg-blue-500/[0.035] text-blue-600 dark:text-blue-400",
              i === 2 || i === 5 ? "border-e border-border/50" : ""
            )}
          >
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}
