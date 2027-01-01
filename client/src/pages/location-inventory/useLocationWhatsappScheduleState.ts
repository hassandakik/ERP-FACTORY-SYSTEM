// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  type LocationWhatsappScheduleDialogProps,
  type LookupRow,
  type ScheduleConfig,
  type ScheduleFrequency,
} from "./scheduleStatus";
import { API } from "@/lib/api/endpoints";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";
import { useSaveAction } from "@/hooks/use-save-action";

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const scheduleSchema = z.object({
  enabled: z.boolean(),
  frequency: z.custom<ScheduleFrequency>(),
  daysOfWeek: z.array(z.number()),
  sendTime: z.string(),
  timezone: z.string(),
  includeCost: z.boolean(),
  includeZeroStock: z.boolean(),
  includeNegativeStock: z.boolean(),
  stockGroupId: z.string(),
  categoryId: z.string(),
});

const NEW_SCHEDULE: z.input<typeof scheduleSchema> = {
  enabled: false,
  frequency: "daily",
  daysOfWeek: EVERY_DAY,
  sendTime: "18:00",
  timezone: "Africa/Lubumbashi",
  includeCost: false,
  includeZeroStock: false,
  includeNegativeStock: true,
  stockGroupId: "all",
  categoryId: "all",
};

async function loadSchedule(locationId: number): Promise<ScheduleConfig> {
  const response = await fetch(`/api/locations/${locationId}/whatsapp-schedule`, { credentials: "include" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const fallback = locationInventoryText("location-inventory.failedToLoadSchedule", { status: response.status });
    throw new Error(body?.message || fallback);
  }
  return response.json();
}

export function useLocationWhatsappScheduleState(
  location: LocationWhatsappScheduleDialogProps["location"],
  companyId: LocationWhatsappScheduleDialogProps["companyId"]
) {
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(scheduleSchema, NEW_SCHEDULE);
  const [enabled, setEnabled] = useFormDialogValue(form, "enabled");
  const [frequency, setFrequency] = useFormDialogValue(form, "frequency");
  const [daysOfWeek, setDaysOfWeek] = useFormDialogValue(form, "daysOfWeek");
  const [sendTime, setSendTime] = useFormDialogValue(form, "sendTime");
  const timezone = form.watch("timezone");
  const [includeCost, setIncludeCost] = useFormDialogValue(form, "includeCost");
  const [includeZeroStock, setIncludeZeroStock] = useFormDialogValue(form, "includeZeroStock");
  const [includeNegativeStock, setIncludeNegativeStock] = useFormDialogValue(form, "includeNegativeStock");
  const [stockGroupId, setStockGroupId] = useFormDialogValue(form, "stockGroupId");
  const [categoryId, setCategoryId] = useFormDialogValue(form, "categoryId");

  const whatsappReady = Boolean(location.whatsappGroupChatId && location.whatsappStockReportsEnabled);

  const scheduleQuery = useQuery<ScheduleConfig>({
    queryKey: [API.locations.list.path, location.id, "whatsapp-schedule", companyId],
    queryFn: () => loadSchedule(location.id),
    enabled: open && !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const stockGroupsQuery = useQuery<LookupRow[]>({
    queryKey: companyId ? [API.stockGroups.list.path, companyId, "location-stock-schedule"] : [],
    queryFn: async () => {
      const response = await fetch(API.stockGroups.list.path, { credentials: "include" });
      if (!response.ok) throw new Error(locationInventoryText("location-inventory.failedToLoadStock"));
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
      if (!response.ok) throw new Error(locationInventoryText("location-inventory.failedToLoadStock2"));
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
    enabled: open && !!companyId,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const schedule = scheduleQuery.data;
    if (!open || !schedule) return;
    // Preserve a sensitive existing configuration; a viewer without cost access
    // must explicitly downgrade it before they can save other schedule changes.
    form.reset({
      enabled: schedule.enabled,
      frequency: schedule.frequency,
      daysOfWeek: schedule.daysOfWeek?.length ? schedule.daysOfWeek : EVERY_DAY,
      sendTime: schedule.sendTime || "18:00",
      timezone: schedule.timezone || "Africa/Lubumbashi",
      includeCost: schedule.includeCost,
      includeZeroStock: schedule.includeZeroStock,
      includeNegativeStock: schedule.includeNegativeStock,
      stockGroupId: schedule.stockGroupId == null ? "all" : String(schedule.stockGroupId),
      categoryId: schedule.categoryId == null ? "all" : String(schedule.categoryId),
    });
  }, [open, scheduleQuery.data, form]);

  const saveMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("PUT", `/api/locations/${location.id}/whatsapp-schedule`, {
        enabled,
        frequency,
        daysOfWeek: frequency === "daily" ? EVERY_DAY : daysOfWeek,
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
    success: (saved: ScheduleConfig) => scheduleSavedMessage(saved, location.name),
    onSaved: (saved: ScheduleConfig) => {
      queryClient.setQueryData([API.locations.list.path, location.id, "whatsapp-schedule", companyId], saved);
      setOpen(false);
    },
    errorTitle: locationInventoryText("location-inventory.scheduleSaveFailed"),
  });
  return {
    recordChanges,
    open,
    setOpen,
    form,
    enabled,
    setEnabled,
    frequency,
    setFrequency,
    daysOfWeek,
    setDaysOfWeek,
    sendTime,
    setSendTime,
    timezone,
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

function scheduleSavedMessage(saved: ScheduleConfig, name: string) {
  if (!saved.enabled)
    return {
      title: locationInventoryText("location-inventory.automaticStockReportDisabled"),
      description: locationInventoryText("location-inventory.theAutomaticWhatsappStock", { name }),
    };
  return {
    title: locationInventoryText("location-inventory.automaticStockReportScheduled"),
    description: locationInventoryText(
      saved.includeCost ? "location-inventory.willSendWithCost" : "location-inventory.willSendWithoutCost",
      { name, sendTime: saved.sendTime, timezone: saved.timezone }
    ),
  };
}
