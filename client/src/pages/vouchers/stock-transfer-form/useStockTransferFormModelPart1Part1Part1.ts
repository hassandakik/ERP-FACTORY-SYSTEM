// Extracted from ./useStockTransferFormModelPart1Part1.ts
import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAppMode, useModePrefix } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import type { Location, StockItem } from "../stocktransferform/types";

export function useStockTransferFormModelPart1Part1Part1(
  posUser: { assignedLocationId?: number | null } | undefined,
  isPOS: boolean,
  voucherIdToEdit: number | null
) {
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
    queryKey: ["/api/stock-items/light", selectedCompany?.id],
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["/api/locations", selectedCompany?.id],
  });
  const { data: myLocations = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: ["/api/my-locations"],
    enabled: isPOS,
  });

  const posLocation = isPOS && posLocationId ? locations.find((l) => l.id === posLocationId) : null;
  const posLocationName = posLocation?.name || "";

  const { data: voucherToEdit } = useQuery({
    queryKey: ["/api/vouchers", voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => {
      const res = await fetch(`/api/vouchers/${voucherIdToEdit}`);
      if (!res.ok) throw new Error("Failed to fetch voucher");
      return res.json();
    },
  });

  const { data: stockTransferToEdit } = useQuery({
    queryKey: ["/api/stock-transfers", voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => {
      const res = await fetch(`/api/stock-transfers?voucherId=${voucherIdToEdit}`);
      if (!res.ok) throw new Error("Failed to fetch stock transfer");
      const data = await res.json();
      return Array.isArray(data) ? data[0] : data;
    },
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
