import { useWasteEntryForm, type WasteEntryPayload } from "./useWasteEntryForm";
// Extracted from ./FactoryWaste.tsx
import { useState } from "react";
import { type PeriodFilterValue } from "@/components/ui/period-filter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useQuery } from "@tanstack/react-query";
import { linkedDate, useLinkParams } from "@/hooks/use-link-params";
import { useSaveAction } from "@/hooks/use-save-action";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getDefaultDateRange, type WasteEntry } from "./FactoryWasteHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export function useFactoryWasteState() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const { selectedCompany } = useCompany();
  const { formatDisplayDate } = useDateFormat();
  const recordChanges = useExistingRecordChangeAccess();
  const canAddWaste = recordChanges.canCreate("POST", "/api/factory/waste");
  const linkedDay = linkedDate(useLinkParams(["date"]).date);
  const [period, setPeriod] = useState<PeriodFilterValue>(() => {
    if (linkedDay) return { fromDate: linkedDay, toDate: linkedDay, preset: "custom" };
    const { from, to } = getDefaultDateRange();
    return { fromDate: from, toDate: to, preset: "custom" };
  });
  const { fromDate: from, toDate: to } = period;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  const entryForm = useWasteEntryForm();

  const wasteKey = companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to);
  const wasteQuery = useQuery<WasteEntry[]>({
    queryKey: wasteKey,
    enabled: Boolean(selectedCompany?.id),
    queryFn: () => readWasteEntries(from, to),
  });

  const createMutation = useSaveAction({
    mutationFn: async (data: WasteEntryPayload) => {
      const res = await factoryApiRequest("POST", "/api/factory/waste", data);
      return res.json();
    },
    invalidate: [wasteKey],
    onSaved: () => {
      setDialogOpen(false);
      entryForm.reset();
    },
    errorTitle: t("factory-raw.saveFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      await factoryApiRequest("DELETE", `/api/factory/waste/${id}`);
    },
    invalidate: [wasteKey],
    onSaved: () => {
      setPendingDeleteId(null);
    },
    errorTitle: t("factory-raw.deleteFailed"),
  });

  return {
    companyId: selectedCompany?.id,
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
    entryForm,
    wasteQuery,
    createMutation,
    deleteMutation,
  };
}

async function readWasteEntries(from: string, to: string) {
  const res = await fetch(`/api/factory/waste?from=${from}&to=${to}`);
  if (!res.ok) throw new Error(factoryRawText("factory-raw.failedToLoadWaste"));
  // The kilos are a database decimal, so they arrive as text.
  const entries: WasteEntry[] = await res.json();
  return entries.map((entry) => ({ ...entry, kgWaste: Number(entry.kgWaste) || 0 }));
}
