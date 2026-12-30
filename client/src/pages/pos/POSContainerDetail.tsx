import { downloadContainerPackingList } from "@/lib/containerPackingListExcel";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { ArrowLeft, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { searchAny } from "@shared/searchNormalization";
import { Skeleton } from "@/components/ui/skeleton";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { POSContainerDetailView, type PosContainerDetailResponse } from "./POSContainerDetailView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

async function loadContainerDetail(id: string): Promise<PosContainerDetailResponse> {
  const response = await fetch(`/api/pos/containers-otw/${encodeURIComponent(id)}`, {
    credentials: "include",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || posText("pos.failedToLoadContainer"));
  return body;
}

export default function POSContainerDetail() {
  const { t } = useModuleTranslation(posCatalog);

  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const containerId = params.id;

  const { data, isLoading, isError, error } = useQuery<PosContainerDetailResponse>({
    queryKey: ["/api/pos/containers-otw/detail", containerId],
    queryFn: () => loadContainerDetail(containerId),
    enabled: Boolean(containerId),
    staleTime: 30_000,
  });

  const filteredItems = useMemo(() => {
    if (!data) return [];
    if (!search.trim()) return data.items;
    return data.items.filter((item) => searchAny(search, item.itemCode, item.itemName));
  }, [data, search]);

  async function exportNoCostNoFreight() {
    if (!data) return;
    try {
      await downloadContainerPackingList({
        supplier: data.container.supplierCode || data.container.supplierName || "",
        containerNumber: data.container.containerNumber || "",
        truckNumber: data.container.numberPlate || "",
        items: data.items.map((item) => ({
          code: item.itemCode || "",
          name: item.itemName || "",
          quantity: Number.parseFloat(item.quantity) || 0,
        })),
      });

      toast({
        title: t("pos.pOSContainerDetail.noCostExportDownloaded"),
        description: t("pos.pOSContainerDetail.theFileUsesTheSameLayout"),
      });
    } catch (exportError) {
      toast({
        title: t("pos.pOSContainerDetail.exportFailed"),
        description: exportError instanceof Error ? exportError.message : t("pos.unableToCreateExcel"),
        variant: "destructive",
      });
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4 p-3 sm:p-4" data-testid="pos-container-detail-loading">
        <Skeleton className="h-12 w-80 max-w-full" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-72 items-center justify-center p-4 text-center">
        <div>
          <Package className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-medium">{t("pos.pOSContainerDetail.containerUnavailable")}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : t("pos.containerNotFound")}
          </p>
          <Button variant="outline" className="mt-4" onClick={() => setLocation("/pos-containers")}>
            <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("pos.pOSContainerDetail.backToContainers")}
          </Button>
        </div>
      </div>
    );
  }

  const supplier = data.container.supplierCode || data.container.supplierName || "—";

  return (
    <POSContainerDetailView
      data={data}
      exportNoCostNoFreight={exportNoCostNoFreight}
      supplier={supplier}
      formatDisplayDate={formatDisplayDate}
      search={search}
      setSearch={setSearch}
      filteredItems={filteredItems}
    />
  );
}
