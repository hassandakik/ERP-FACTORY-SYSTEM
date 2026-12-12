// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  type LocationWhatsappScheduleDialogProps,
  type LookupRow,
  type ScheduleConfig,
  type ScheduleFrequency,
} from "./scheduleStatus";
import { API } from "@/lib/api/endpoints";

export function useLocationWhatsappScheduleState(
  location: LocationWhatsappScheduleDialogProps["location"],
  companyId: LocationWhatsappScheduleDialogProps["companyId"]
) {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [frequency, setFrequency] = useState<ScheduleFrequency>("daily");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [sendTime, setSendTime] = useState("18:00");
  const [timezone, setTimezone] = useState("Africa/Lubumbashi");
  const [includeCost, setIncludeCost] = useState(false);
  const [includeZeroStock, setIncludeZeroStock] = useState(false);
  const [includeNegativeStock, setIncludeNegativeStock] = useState(true);
  const [stockGroupId, setStockGroupId] = useState<string>("all");
  const [categoryId, setCategoryId] = useState<string>("all");

  const whatsappReady = Boolean(location.whatsappGroupChatId && location.whatsappStockReportsEnabled);

  const scheduleQuery = useQuery<ScheduleConfig>({
    queryKey: [API.locations.list.path, location.id, "whatsapp-schedule", companyId],
    queryFn: async () => {
      const response = await fetch(`/api/locations/${location.id}/whatsapp-schedule`, { credentials: "include" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || `Failed to load schedule: ${response.status}`);
      }
      return response.json();
    },
    enabled: open && !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const stockGroupsQuery = useQuery<LookupRow[]>({
    queryKey: companyId ? [API.stockGroups.list.path, companyId, "location-stock-schedule"] : [],
    queryFn: async () => {
      const response = await fetch(API.stockGroups.list.path, { credentials: "include" });
      if (!response.ok) throw new Error(releaseDebtEnglish("Failed to load stock groups"));
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
    enabled: open && !!companyId,
    staleTime: 5 * 60 * 1000,
  });

  const categoriesQuery = useQuery<LookupRow[]>({
    queryKey: companyId ? ["/api/stock-categories", companyId, "location-stock-schedule"] : [],
    queryFn: async () => {
      const response = await fetch("/api/stock-categories", { credentials: "include" });
      if (!response.ok) throw new Error(releaseDebtEnglish("Failed to load stock categories"));
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
    enabled: open && !!companyId,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const schedule = scheduleQuery.data;
    if (!open || !schedule) return;
    setEnabled(schedule.enabled);
    setFrequency(schedule.frequency);
    setDaysOfWeek(schedule.daysOfWeek?.length ? schedule.daysOfWeek : [0, 1, 2, 3, 4, 5, 6]);
    setSendTime(schedule.sendTime || "18:00");
    setTimezone(schedule.timezone || "Africa/Lubumbashi");
    // Preserve a sensitive existing configuration; a viewer without cost access
    // must explicitly downgrade it before they can save other schedule changes.
    setIncludeCost(schedule.includeCost);
    setIncludeZeroStock(schedule.includeZeroStock);
    setIncludeNegativeStock(schedule.includeNegativeStock);
    setStockGroupId(schedule.stockGroupId == null ? "all" : String(schedule.stockGroupId));
    setCategoryId(schedule.categoryId == null ? "all" : String(schedule.categoryId));
  }, [open, scheduleQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("PUT", `/api/locations/${location.id}/whatsapp-schedule`, {
        enabled,
        frequency,
        daysOfWeek: frequency === "daily" ? [0, 1, 2, 3, 4, 5, 6] : daysOfWeek,
        sendTime,
        timezone,
        includeCost,
        includeZeroStock,
        includeNegativeStock,
        stockGroupId: stockGroupId === "all" ? null : Number(stockGroupId),
        categoryId: categoryId === "all" ? null : Number(categoryId),
      });
      return response.json();
    },
    onSuccess: (saved: ScheduleConfig) => {
      queryClient.setQueryData([API.locations.list.path, location.id, "whatsapp-schedule", companyId], saved);
      toast({
        title: saved.enabled ? "Automatic stock report scheduled" : "Automatic stock report disabled",
        description: saved.enabled
          ? `${location.name} will send ${saved.includeCost ? "WITH COST" : "WITHOUT COST"} at ${saved.sendTime} (${saved.timezone}).`
          : `The automatic WhatsApp stock report for ${location.name} is off.`,
      });
      setOpen(false);
    },
    onError: (error: Error) => {
      toast({ title: "Schedule save failed", description: error.message, variant: "destructive" });
    },
  });
  return {
    recordChanges,
    open,
    setOpen,
    enabled,
    setEnabled,
    frequency,
    setFrequency,
    daysOfWeek,
    setDaysOfWeek,
    sendTime,
    setSendTime,
    timezone,
    setTimezone,
    includeCost,
    setIncludeCost,
    includeZeroStock,
    setIncludeZeroStock,
    includeNegativeStock,
    setIncludeNegativeStock,
    stockGroupId,
    setStockGroupId,
    categoryId,
    setCategoryId,
    whatsappReady,
    scheduleQuery,
    stockGroupsQuery,
    categoriesQuery,
    saveMutation,
  };
}
