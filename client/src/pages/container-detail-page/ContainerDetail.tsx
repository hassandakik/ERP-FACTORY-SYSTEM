import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Package } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import type { Supplier } from "@shared/schema";
import { useContainerDetailModel } from "../containerdetail/useContainerDetailModel";
import { ContainerDetailErpView } from "../containerdetail/components/ContainerDetailErpView";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

export default function ContainerDetail({ id: idProp, forceErp }: { id?: string; forceErp?: boolean }) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const model = useContainerDetailModel({ id: idProp, forceErp });
  const { selectedCompany } = useCompany();
  const { data: containerSuppliers = [] } = useQuery<Supplier[]>({
    queryKey: companyQueryKey(API.suppliers.list.path, selectedCompany?.id, "allow-parent-fallback"),
    queryFn: async () => {
      const res = await fetch("/api/suppliers?allowParentFallback=true", { credentials: "include" });
      if (!res.ok) throw res;
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !model.isSupplierPartner,
  });
  const { isSupplierPartner, containerData, isLoading, containerError, retryContainer, backUrl } = model;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!containerData && !isSupplierPartner) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <Package className="w-16 h-16 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">
          {containerError
            ? t("container-detail-page.unableLoadContainer")
            : t("container-detail-page.containerNotFound")}
        </h2>
        {containerError && (
          <>
            <p className="text-sm text-muted-foreground mb-4 text-center">
              {t("container-detail-page.containerDetails")}
            </p>
            <Button variant="outline" className="mb-3" onClick={() => void retryContainer()}>
              {t("container-detail-page.retry")}
            </Button>
          </>
        )}
        <Link href={backUrl}>
          <Button variant="outline">
            <ArrowLeft className="w-4 h-4 me-2 rtl:-scale-x-100" />
            {t("container-detail-page.backContainers")}
          </Button>
        </Link>
      </div>
    );
  }

  const erpModel = {
    ...model,
    suppliers: containerSuppliers.length > 0 ? containerSuppliers : model.suppliers,
  };
  return <ContainerDetailErpView model={erpModel} />;
}
