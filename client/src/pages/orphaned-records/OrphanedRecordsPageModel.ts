// Extracted from ./OrphanedRecords.tsx: state, queries and handlers for OrphanedRecordsPage.
import { useSaveAction } from "@/hooks/use-save-action";
import { useQuery, useMutation, useQueryClient, type Query } from "@tanstack/react-query";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { OrphanedRecordsResponse, StockGroupArchive } from "./orphanedRecordsTypes";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { orphanedRecordsCatalog, orphanedRecordsText } from "@/i18n/catalog/orphaned-records";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { refreshGroups } from "@/lib/refreshGroups";

const isOpenArchiveRow = (row: StockGroupArchive | null, companyId: number) =>
  !!row &&
  row.companyId === companyId &&
  Number.isSafeInteger(row.id) &&
  row.restoredAt == null &&
  row.deletedAt == null;

/** The company's open stock-group archives; refuses rows of another company, restored or deleted rows and repeated ids. */
async function loadStockGroupArchives(companyId: number, signal: AbortSignal): Promise<StockGroupArchive[]> {
  const snapshot = captureCompanyReadSnapshot();
  const payload = await apiGetFresh<StockGroupArchive[]>(
    API.stockGroupArchives.root.path,
    orphanedRecordsText("orphaned-records.unableToLoadStock"),
    {
      signal,
    }
  );
  assertCompanyReadSnapshot(snapshot);
  if (!Array.isArray(payload) || !payload.every((row) => isOpenArchiveRow(row, companyId))) {
    throw new Error(orphanedRecordsText("orphaned-records.invalidArchiveCompanyOr"));
  }
  if (new Set(payload.map((row) => row.id)).size !== payload.length)
    throw new Error(orphanedRecordsText("orphaned-records.duplicateArchiveRows"));
  return payload;
}

export function useOrphanedRecordsPageModel() {
  const { t } = useModuleTranslation(orphanedRecordsCatalog);
  const appMode = useAppMode();
  const companyContext = useOptionalCompany();
  const company = companyContext?.selectedCompany;
  const archivesScopeReady =
    !!company?.id &&
    !companyContext?.isLoading &&
    !companyContext?.isCheckingCompanySession &&
    !companyContext?.isSyncingCompany &&
    !companyContext?.error;
  const modeApiRequest = getApiRequest(appMode);
  const { formatDisplayDate } = useDateFormat();
  const { formatAmount } = useCurrencyContext();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedVouchers, setSelectedVouchers] = useState<number[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>("");

  const {
    data: recordsData,
    isLoading,
    isError,
    refetch,
  } = useQuery<OrphanedRecordsResponse>({
    queryKey: ["/api/orphaned-records"],
  });

  const orphanedRecords = recordsData?.orphanedVouchers || [];
  const unbalancedRecords = recordsData?.unbalancedVouchers || [];

  const { data: locations = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: [API.locations.list.path],
  });

  const archiveQuery = useQuery<StockGroupArchive[]>({
    queryKey: [API.stockGroupArchives.root.path, company?.id, company?.role, appMode],
    enabled: archivesScopeReady,
    queryFn: ({ signal }) => loadStockGroupArchives(Number(company?.id), signal),
  });
  const archivesLoading = !archivesScopeReady || archiveQuery.isLoading || archiveQuery.isFetching;
  const archivesError = archiveQuery.isError;
  const refetchArchives = archiveQuery.refetch;
  const stockGroupArchives =
    !archivesLoading && !archivesError && archiveQuery.isSuccess && !archiveQuery.isPlaceholderData
      ? archiveQuery.data
      : [];

  const restoreArchiveMutation = useSaveAction({
    mutationFn: async (archiveId: number) => {
      return modeApiRequest("POST", `/api/stock-group-archives/${archiveId}/restore`);
    },
    invalidate: [[API.stockGroupArchives.root.path], ...refreshGroups.stockItems],
    success: { title: t("orphaned-records.restored"), description: t("orphaned-records.stockGroupInventoryRestored") },
    errorTitle: t("orphaned-records.restoreFailed"),
  });

  const deleteArchiveMutation = useSaveAction({
    mutationFn: async ({ archiveId, permanent }: { archiveId: number; permanent: boolean }) => {
      return modeApiRequest("DELETE", `/api/stock-group-archives/${archiveId}?permanent=${permanent}`);
    },
    invalidate: [[API.stockGroupArchives.root.path]],
    success: { title: t("orphaned-records.deleted"), description: t("orphaned-records.archiveDeletedSuccessfully") },
    errorTitle: t("orphaned-records.deleteFailed"),
  });

  const reassignMutation = useReassignMutation(
    modeApiRequest,
    toast,
    queryClient,
    setSelectedVouchers,
    setSelectedLocation
  );

  const deleteAllMutation = useSaveAction({
    mutationFn: async () => {
      const res = await modeApiRequest("DELETE", "/api/orphaned-records/delete-all");
      return res.json();
    },
    invalidate: [
      ["/api/orphaned-records"],
      {
        predicate: (query) => showsMovedRecords(query),
        refetchType: "active",
      },
    ],
    success: (data) => ({
      title: t("orphaned-records.deleted"),
      description: t("orphaned-records.orphanedVouchersPermanentlyDel", { deleted: String(data.deleted) }),
    }),
    onSaved: () => setSelectedVouchers([]),
    errorTitle: t("orphaned-records.deleteFailed"),
  });

  const handleSelectAll = () => {
    if (selectedVouchers.length === orphanedRecords.length) {
      setSelectedVouchers([]);
    } else {
      setSelectedVouchers(orphanedRecords.map((v) => v.id));
    }
  };

  const handleToggleVoucher = (id: number) => {
    setSelectedVouchers((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  };

  const handleReassign = () => {
    if (selectedVouchers.length === 0) {
      toast({
        title: t("orphaned-records.missingInformation"),
        description: t("orphaned-records.pleaseSelectRecordsTo"),
        variant: "destructive",
      });
      return;
    }
    if (!selectedLocation) {
      toast({
        title: t("orphaned-records.missingInformation"),
        description: t("orphaned-records.pleaseSelectALocation"),
        variant: "destructive",
      });
      return;
    }
    reassignMutation.mutate({
      voucherIds: selectedVouchers,
      newLocationId: parseInt(selectedLocation),
    });
  };

  return {
    formatDisplayDate,
    formatAmount,
    selectedVouchers,
    selectedLocation,
    setSelectedLocation,
    recordsData,
    isLoading,
    isError,
    refetch,
    orphanedRecords,
    unbalancedRecords,
    locations,
    stockGroupArchives,
    archivesLoading,
    archivesError,
    refetchArchives,
    restoreArchiveMutation,
    deleteArchiveMutation,
    reassignMutation,
    deleteAllMutation,
    handleSelectAll,
    handleToggleVoucher,
    handleReassign,
  };
}

export type OrphanedRecordsPageModel = ReturnType<typeof useOrphanedRecordsPageModel>;

function showsMovedRecords(query: Query<unknown, Error, unknown, readonly unknown[]>) {
  const key = query.queryKey[0];
  return (
    typeof key === "string" && (key.startsWith("/api/sales-report") || key.startsWith("/api/dashboard/sales-report"))
  );
}

function useReassignMutation(
  modeApiRequest: import("../../lib/factoryApiHelpers").RequestDelegate,
  toast: ReturnType<typeof useToast>["toast"],
  queryClient: import("@tanstack/query-core").QueryClient,
  setSelectedVouchers: React.Dispatch<React.SetStateAction<number[]>>,
  setSelectedLocation: React.Dispatch<React.SetStateAction<string>>
) {
  const { t } = useModuleTranslation(orphanedRecordsCatalog);
  return useMutation({
    mutationFn: async (data: { voucherIds: number[]; newLocationId: number }) => {
      return modeApiRequest("POST", "/api/orphaned-records/reassign", data);
    },
    onSuccess: async (res) => {
      const data = (await res.json()) as { updated: number; newLocationName: string };
      toast({
        title: t("orphaned-records.updated"),
        description: t("orphaned-records.recordsReassignedTo", {
          updated: String(data.updated),
          newLocationName: String(data.newLocationName),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/orphaned-records"] });
      void queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            typeof key === "string" &&
            (key.startsWith("/api/sales-report") || key.startsWith("/api/dashboard/sales-report"))
          );
        },
        refetchType: "active",
      });
      setSelectedVouchers([]);
      setSelectedLocation("");
    },
    onError: saveErrorToast(toast, { title: t("orphaned-records.reassignFailed") }),
  });
}
