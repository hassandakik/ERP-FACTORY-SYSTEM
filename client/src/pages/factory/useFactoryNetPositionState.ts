import { useState } from "react";
import { useFactoryNetPositionReport } from "./factorynetposition/useFactoryNetPositionReport";

export function useFactoryNetPositionState() {
  const [asOf, setAsOf] = useState("");
  const [fxHistorySide, setFxHistorySide] = useState<"gain" | "loss" | null>(null);
  const report = useFactoryNetPositionReport(asOf, true);
  const { data } = report;
  const isPositive = (data?.netPosition ?? 0) >= 0;
  const hasPendingVerified =
    (data?.pendingOrders?.length ?? 0) + (data?.verifiedOrders?.length ?? 0) + (data?.loadingOrders?.length ?? 0) > 0;
  return { ...report, asOf, fxHistorySide, hasPendingVerified, isPositive, setAsOf, setFxHistorySide };
}
