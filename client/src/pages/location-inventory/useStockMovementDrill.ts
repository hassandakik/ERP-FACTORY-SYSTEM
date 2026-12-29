// Owns the stock-movement drill dialog opened from the all-stock view.
import { useState } from "react";
import { useLocation as useRoute } from "wouter";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { StockMovementDialogProps } from "./useStockMovementDialogState";
import type { StockMovementItem, StockMovementMonth, StockMovementPeriod } from "./locationInventoryTypes";

export function useStockMovementDrill(): {
  openMovement: (item: StockMovementItem) => void;
  dialogProps: StockMovementDialogProps;
} {
  const [, navigate] = useRoute();
  const { formatAmount } = useCurrencyContext();
  const [stockMovementOpen, setStockMovementOpen] = useState(false);
  const [stockMovementItem, setStockMovementItem] = useState<StockMovementItem | null>(null);
  const [stockMovementPeriod, setStockMovementPeriod] = useState<StockMovementPeriod>(() =>
    getDefaultPeriodValue("this_month")
  );
  const [drillMonth, setDrillMonth] = useState<StockMovementMonth | null>(null);
  return {
    openMovement: (item) => {
      setDrillMonth(null);
      setStockMovementItem(item);
      setStockMovementOpen(true);
    },
    dialogProps: {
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
    },
  };
}
