// Extracted from ./useStockAdjustmentFormModel.ts
import { useRef } from "react";
import { useEditSourceQuery } from "@/hooks/use-edit-source-query";
import { useQuery } from "@tanstack/react-query";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAppMode, useModePrefix } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import type {
  Location,
  StockAdjustmentFormData,
  StockAdjustmentFormProps,
  StockItem,
} from "../stockadjustmentform/types";
import { stockAdjustmentFormSchema } from "../stockadjustmentform/utils";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";

interface StockAdjustmentItemResponse {
  stockItemId: number;
  quantity: string;
  rate?: string;
}

/** The saved voucher; its lines name items this browser's item list may lack. */
interface AdjustmentVoucher {
  id: number;
  voucherDate: string;
  optional?: boolean;
  adjustmentData?: { items?: { stockItemId: number; stockItemName?: string; stockItemCode?: string }[] } | null;
}

interface StockAdjustmentResponse {
  id?: number;
  locationId?: number;
  adjustmentType?: string;
  notes?: string | null;
  items?: StockAdjustmentItemResponse[];
}

export function useStockAdjustmentFormData(voucherIdToEdit: StockAdjustmentFormProps["voucherIdToEdit"]) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const modePrefix = useModePrefix();
  const { formatAmount } = useCurrencyContext();
  const [, setLocation] = useLocation();
  const hydratedVoucherIdRef = useRef<number | null>(null);

  const { data: stockItems = [] } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path, selectedCompany?.id],
  });

  const { data: voucherToEdit } = useEditSourceQuery<AdjustmentVoucher>({
    queryKey: [API.vouchers.root.path, voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => {
      const res = await fetch(`/api/vouchers/${voucherIdToEdit}`);
      if (!res.ok) throw new Error(t("vouchers.failedToFetchVoucher"));
      return res.json();
    },
  });

  const { data: stockAdjustmentToEdit } = useEditSourceQuery<StockAdjustmentResponse>({
    queryKey: ["/api/stock-adjustments", voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => loadStockAdjustmentToEdit(voucherIdToEdit),
  });

  const stockAdjustmentForm = useForm<StockAdjustmentFormData>({
    resolver: zodResolver(stockAdjustmentFormSchema),
    defaultValues: {
      voucherDate: new Date(),
      locationId: 0,
      entries: [{ type: "CONSUME", stockItemId: 0, stockItemCode: "", stockItemName: "", quantity: "", rate: "" }],
      notes: "",
      optional: false,
    },
  });

  const {
    fields: adjustmentFields,
    append: appendAdjustment,
    remove: removeAdjustment,
  } = useFieldArray({
    control: stockAdjustmentForm.control,
    name: "entries",
  });
  return {
    toast,
    modeApiRequest,
    modePrefix,
    formatAmount,
    setLocation,
    hydratedVoucherIdRef,
    stockItems,
    locations,
    voucherToEdit,
    stockAdjustmentToEdit,
    stockAdjustmentForm,
    adjustmentFields,
    appendAdjustment,
    removeAdjustment,
  };
}

async function loadStockAdjustmentToEdit(voucherIdToEdit: number | null) {
  const res = await fetch(`/api/stock-adjustments?voucherId=${voucherIdToEdit}`);
  if (!res.ok) throw new Error(vouchersText("vouchers.failedToFetchStock"));
  const data = await res.json();
  return Array.isArray(data) ? data[0] : data;
}
