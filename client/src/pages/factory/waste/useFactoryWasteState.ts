// Extracted from ./FactoryWaste.tsx
import { useState, useEffect, type Dispatch, type SetStateAction } from "react";
import { addDays, format } from "date-fns";
import { parsePeriodFilterDate, type PeriodFilterValue } from "@/components/ui/period-filter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getDefaultDateRange, type WasteEntry } from "./FactoryWasteHelpers";

import { toIsoLocalDate } from "@/lib/format/dates";

/** Keyboard date navigation: "-" = back 1 day, Shift+"+" = forward 1 day */
function useShiftPeriodShortcut(setPeriod: Dispatch<SetStateAction<PeriodFilterValue>>) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const shift = e.key === "-" ? -1 : e.key === "+" && e.shiftKey ? 1 : 0;
      if (!shift) return;
      e.preventDefault();
      const shiftDate = (value: string) => {
        const date = parsePeriodFilterDate(value);
        return date ? format(addDays(date, shift), "yyyy-MM-dd") : value;
      };
      setPeriod((value) => {
        if (!value.fromDate && !value.toDate) return value;
        return { fromDate: shiftDate(value.fromDate), toDate: shiftDate(value.toDate), preset: "custom" };
      });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setPeriod]);
}

export function useFactoryWasteState() {
  const { selectedCompany } = useCompany();
  const { formatDisplayDate } = useDateFormat();
  const recordChanges = useExistingRecordChangeAccess();
  const canAddWaste = recordChanges.canCreate("POST", "/api/factory/waste");
  const [period, setPeriod] = useState<PeriodFilterValue>(() => {
    const { from, to } = getDefaultDateRange();
    return { fromDate: from, toDate: to, preset: "custom" };
  });
  const { fromDate: from, toDate: to } = period;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  const [formDate, setFormDate] = useState(toIsoLocalDate(new Date()));
  const [formKg, setFormKg] = useState("");
  const [formWasteType, setFormWasteType] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formMixBatchId, setFormMixBatchId] = useState("");
  const [formSupplierId, setFormSupplierId] = useState("");
  const [formContainerId, setFormContainerId] = useState("");

  useShiftPeriodShortcut(setPeriod);

  const wasteQuery = useQuery<WasteEntry[]>({
    queryKey: companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/waste?from=${from}&to=${to}`);
      if (!res.ok) throw new Error("Failed to load waste entries");
      return res.json();
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: {
      date: string;
      kgWaste: number;
      wasteType?: string;
      reason?: string;
      mixBatchId?: number;
      supplierId?: number;
      containerId?: number;
    }) => {
      const res = await factoryApiRequest("POST", "/api/factory/waste", data);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to),
      });
      setDialogOpen(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      await factoryApiRequest("DELETE", `/api/factory/waste/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to),
      });
      setPendingDeleteId(null);
    },
  });

  function resetForm() {
    setFormDate(toIsoLocalDate(new Date()));
    setFormKg("");
    setFormWasteType("");
    setFormReason("");
    setFormMixBatchId("");
    setFormSupplierId("");
    setFormContainerId("");
  }
  return {
    formatDisplayDate,
    recordChanges,
    canAddWaste,
    from,
    period,
    setPeriod,
    to,
    dialogOpen,
    setDialogOpen,
    setPendingDeleteId,
    pendingDeleteId,
    formDate,
    setFormDate,
    formKg,
    setFormKg,
    formWasteType,
    setFormWasteType,
    formReason,
    setFormReason,
    formMixBatchId,
    setFormMixBatchId,
    formSupplierId,
    setFormSupplierId,
    formContainerId,
    setFormContainerId,
    wasteQuery,
    createMutation,
    deleteMutation,
  };
}
