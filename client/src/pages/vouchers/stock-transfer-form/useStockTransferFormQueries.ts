// Extracted from ./useStockTransferFormState.ts
import { useEditSourceQuery } from "@/hooks/use-edit-source-query";
import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAppMode, useModePrefix } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import type { Location, StockItem } from "../stocktransferform/types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";

export function useStockTransferFormQueries(
  posUser: { assignedLocationId?: number | null } | undefined,
  isPOS: boolean,
  voucherIdToEdit: number | null
) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const modePrefix = useModePrefix();
  const { formatAmount } = useCurrencyContext();
  const [, setLocation] = useLocation();
  const posLocationId = posUser?.assignedLocationId;
  const hydratedVoucherIdRef = useRef<number | null>(null);
  const lastKnownTransferIdRef = useRef<number | null>(null);
  const savingTransferRevisionRef = useRef(false);

  const { data: stockItems = [] } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path, selectedCompany?.id],
  });
  const { data: myLocations = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: ["/api/my-locations"],
    enabled: isPOS,
  });

  const posLocation = isPOS && posLocationId ? locations.find((l) => l.id === posLocationId) : null;
  const posLocationName = posLocation?.name || "";

  const { data: voucherToEdit } = useEditSourceQuery({
    queryKey: [API.vouchers.root.path, voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => {
      const res = await fetch(`/api/vouchers/${voucherIdToEdit}`);
      if (!res.ok) throw new Error(t("vouchers.failedToFetchVoucher"));
      return res.json();
    },
  });

  const { data: stockTransferToEdit } = useEditSourceQuery({
    queryKey: [API.stockTransfers.root.path, voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => loadStockTransferToEdit(voucherIdToEdit),
    staleTime: 15000,
  });

  if (stockTransferToEdit?.id) lastKnownTransferIdRef.current = stockTransferToEdit.id;
  return {
    toast,
    selectedCompany,
    modeApiRequest,
    modePrefix,
    formatAmount,
    setLocation,
    posLocationId,
    hydratedVoucherIdRef,
    lastKnownTransferIdRef,
    savingTransferRevisionRef,
    stockItems,
    locations,
    myLocations,
    posLocationName,
    voucherToEdit,
    stockTransferToEdit,
  };
}

async function loadStockTransferToEdit(voucherIdToEdit: number | null) {
  const res = await fetch(`/api/stock-transfers?voucherId=${voucherIdToEdit}`);
  if (!res.ok) throw new Error(vouchersText("vouchers.failedToFetchStock2"));
  const data = await res.json();
  return Array.isArray(data) ? data[0] : data;
}
