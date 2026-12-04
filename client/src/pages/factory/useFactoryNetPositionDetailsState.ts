// Extracted from ./FactoryNetPositionDetails.tsx
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAccountDisplayOrder } from "@/hooks/useAccountDisplayOrder";
import { type InlineOrderActions } from "@/components/accounts/InlineOrderButtons";
import { useFactoryNetPositionReport } from "./factorynetposition/useFactoryNetPositionReport";

export function useFactoryNetPositionDetailsState() {
  const { formatAmount } = useCurrencyContext();
  const accountOrder = useAccountDisplayOrder();
  const displayLayout = accountOrder.layout;
  const orderActions: InlineOrderActions = {
    canArrange: accountOrder.canArrange,
    arranging: accountOrder.arranging,
    isSaving: accountOrder.isSaving,
    swap: accountOrder.swap,
    move: accountOrder.move,
  };
  // Empty selection means "company business today" resolved by the API.
  // A browser in a different timezone must not pick the accounting cutoff.
  const [asOf, setAsOf] = useState<string>("");
  const [fxHistorySide, setFxHistorySide] = useState<"gain" | "loss" | null>(null);
  const queryClient = useQueryClient();
  const report = useFactoryNetPositionReport(asOf, false);
  return {
    formatAmount,
    accountOrder,
    displayLayout,
    orderActions,
    asOf,
    setAsOf,
    setFxHistorySide,
    fxHistorySide,
    queryClient,
    ...report,
  };
}
