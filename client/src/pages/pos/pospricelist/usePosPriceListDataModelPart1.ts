// Extracted from ./usePosPriceListDataModel.ts
import { useState, useEffect, useRef } from "react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";

export function usePosPriceListDataModelPart1() {
  const { formatAmount } = useCurrencyContext();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [salesPeriod, setSalesPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("all_time"));
  const [editingItem, setEditingItem] = useState<{ stockItemId: number; locationId: number; value: string } | null>(
    null
  );
  const [showUnpriced, setShowUnpriced] = useState(false);
  const [hideZeroQty, setHideZeroQty] = useState(false);
  const [showZeroQty, setShowZeroQty] = useState(false);
  const [hiddenUnpricedGroups, setHiddenUnpricedGroups] = useState<Set<string>>(new Set());
  const [hiddenLocations, setHiddenLocations] = useState<Set<number>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const editingItemRef = useRef(editingItem);
  useEffect(() => {
    editingItemRef.current = editingItem;
  }, [editingItem]);
  useEffect(() => {
    if (editingItem) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingItem]);
  return {
    formatAmount,
    toast,
    recordChanges,
    selectedLocationId,
    setSelectedLocationId,
    search,
    setSearch,
    groupFilter,
    setGroupFilter,
    salesPeriod,
    setSalesPeriod,
    editingItem,
    setEditingItem,
    showUnpriced,
    setShowUnpriced,
    hideZeroQty,
    setHideZeroQty,
    showZeroQty,
    setShowZeroQty,
    hiddenUnpricedGroups,
    setHiddenUnpricedGroups,
    hiddenLocations,
    setHiddenLocations,
    inputRef,
    editingItemRef,
  };
}
