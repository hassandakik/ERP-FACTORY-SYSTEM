// Extracted from ./useFactoryPriceListState.ts
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface FactoryBaleProduct {
  id: number;
  code: string;
  articleCode: string | null;
  name: string;
  nameAr: string | null;
  description: string | null;
  weightPerBaleKg: string | null;
  categoryId: number | null;
  categoryName?: string;
  sellingPrice: string | null;
  productionPrice: string | null;
  active: boolean;
}

interface FactoryCategory {
  id: number;
  name: string;
}

export function useFactoryPriceListData() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const mhd = useFactoryMhdView();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  // Prices are edits to existing products; read-only roles see the list and template only.
  const recordChanges = useExistingRecordChangeAccess();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showZeroOnly, setShowZeroOnly] = useState(false);
  const [editingCell, setEditingCell] = useState<{
    productId: number;
    field: "sellingPrice";
    value: string;
  } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditingCell(null);
  }, [selectedCompany?.id]);

  // Focus only when changing cells, not on every digit typed.
  const editingCellKey = editingCell ? `${editingCell.productId}:${editingCell.field}` : null;
  useEffect(() => {
    if (!editingCellKey) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editingCellKey]);
  const {
    data: products = [],
    isLoading,
    isError: productsError,
    refetch: refetchProducts,
  } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(API.factory.baleProducts.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const { data: categories = [] } = useQuery<FactoryCategory[]>({
    queryKey: companyQueryKey(API.factory.categories.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const updatePriceMutation = useMutation({
    mutationFn: async ({
      id,
      field,
      value,
    }: {
      id: number;
      field: "sellingPrice";
      value: string;
      nextCell?: { productId: number; field: "sellingPrice"; value: string };
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("PATCH", `/api/factory/bale-products/${id}`, { [field]: value });
      return res.json();
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
      // Do not interrupt a different cell selected while the request was in flight.
      setEditingCell((current) => {
        if (!current || current.productId !== variables.id || current.field !== variables.field) return current;
        return variables.nextCell ?? null;
      });
      toast({ title: t("factory-sales.priceUpdated2"), description: t("factory-sales.priceHasBeenSaved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });

  const handleStartEdit = createHandleStartEdit({ recordChanges, setEditingCell });
  return {
    mhd,
    toast,
    modeApiRequest,
    recordChanges,
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    showZeroOnly,
    setShowZeroOnly,
    editingCell,
    setEditingCell,
    setIsUploading,
    isUploading,
    inputRef,
    fileInputRef,
    products,
    refetchProducts,
    productsError,
    isLoading,
    categories,
    updatePriceMutation,
    handleStartEdit,
  };
}

function createHandleStartEdit({
  recordChanges,
  setEditingCell,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  setEditingCell: Dispatch<SetStateAction<{ productId: number; field: "sellingPrice"; value: string } | null>>;
}) {
  return (product: FactoryBaleProduct, field: "sellingPrice") => {
    if (!recordChanges.allowed) return;
    const currentValue = product.sellingPrice || "0";
    setEditingCell({ productId: product.id, field, value: currentValue });
  };
}
