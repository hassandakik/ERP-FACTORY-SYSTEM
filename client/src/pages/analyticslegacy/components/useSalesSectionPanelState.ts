// Extracted from ./SalesSectionPanel.tsx to keep that module under the source-size cap.
import { useState } from "react";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import type { PosAnalyticsCustomer } from "./PosCustomerSalesDialog";

export function useSalesSectionPanelState({ analytics }: { analytics: AnalyticsLegacyState }) {
  const [expandedOrderCustomers, setExpandedOrderCustomers] = useState<Set<string>>(new Set());
  const [selectedPosCustomer, setSelectedPosCustomer] = useState<PosAnalyticsCustomer | null>(null);

  const toggleOrderCustomer = (key: string) => {
    setExpandedOrderCustomers((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  return { ...analytics, expandedOrderCustomers, toggleOrderCustomer, selectedPosCustomer, setSelectedPosCustomer };
}
