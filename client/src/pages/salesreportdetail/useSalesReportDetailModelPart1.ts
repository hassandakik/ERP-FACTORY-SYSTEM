// Extracted from ./useSalesReportDetailModel.ts
import { useState } from "react";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { PLBasis, PLFilter } from "./types";

export function useSalesReportDetailModelPart1() {
  const handleBack = useBackToParent();
  const { formatAmount } = useCurrencyContext();
  const [plFilter, setPlFilter] = useState<PLFilter>("all");
  const [plBasis, setPlBasis] = useState<PLBasis>("config");
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [expandedLocations, setExpandedLocations] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<"items" | "bySale">("items");
  const [expandedVouchers, setExpandedVouchers] = useState<Set<number>>(new Set());

  const ITEM_COLUMNS = [
    { id: "qty" as const, label: "Qty" },
    { id: "costPrice" as const, label: "Cost Price" },
    { id: "pricePerBale" as const, label: "Price / Bale" },
    { id: "costProfitBale" as const, label: "Cost Profit / Bale" },
    { id: "hassanPrice" as const, label: "Hassan's Price" },
    { id: "hassanProfitBale" as const, label: "Hassan's Profit / Bale" },
    { id: "hassanProfitTotal" as const, label: "Hassan's Profit" },
    { id: "costProfitTotal" as const, label: "Cost Profit" },
  ];
  return {
    handleBack,
    formatAmount,
    plFilter,
    setPlFilter,
    plBasis,
    setPlBasis,
    expandedItems,
    setExpandedItems,
    expandedLocations,
    setExpandedLocations,
    viewMode,
    setViewMode,
    expandedVouchers,
    setExpandedVouchers,
    ITEM_COLUMNS,
  };
}
