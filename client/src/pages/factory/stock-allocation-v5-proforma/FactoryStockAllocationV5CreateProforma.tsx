import { ErrorText } from "@/components/error-help/ErrorText";
import { useMemo } from "react";
import { useLocation } from "wouter";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import CreateProformaV5Drawer from "./CreateProformaV5Drawer";
import { toFactoryProformaAllocationArticles } from "@/lib/factoryAllocationReadModel";
import { voidAsync } from "@/lib/voidAsync";
import { useCreateProformaAllocation } from "./useProformaPageAllocation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

function CreateProformaBackHeader({ back }: { back: () => void }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="sm" onClick={back}>
        <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" /> {t("factory-sales.backToStockAllocation")}
      </Button>
      <PageHeader title={t("factory-sales.createProforma")} />
    </div>
  );
}

/**
 * Full-page proforma creation reuses the exact V5 stock allocation figures,
 * regardless of the filters selected on the listing page.
 */
export default function FactoryStockAllocationV5CreateProforma() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const [, navigate] = useLocation();
  const back = () => navigate("/factory/stock-allocation-v5");
  // Create Only roles may add bale batches and customer-order drafts, not proformas.
  const { isCreateOnly } = useExistingRecordChangeAccess();

  const query = useCreateProformaAllocation(!isCreateOnly);
  const articleRows = useMemo(() => toFactoryProformaAllocationArticles(query.data?.rows ?? []), [query.data?.rows]);

  if (isCreateOnly) {
    return (
      <div className="flex h-full flex-col gap-4 p-4" data-testid="page-v5-create-denied">
        <CreateProformaBackHeader back={back} />
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <AlertTriangle className="h-4 w-4" />
          {t("factory-sales.yourRoleCanCreate")}
        </p>
      </div>
    );
  }

  if (query.isPending) {
    return (
      <div className="flex h-full items-center justify-center" data-testid="page-v5-create-loading">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex h-full flex-col gap-4 p-4" data-testid="page-v5-create-error">
        <CreateProformaBackHeader back={back} />
        <ErrorText className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          {query.error.message}
        </ErrorText>
        <Button
          variant="outline"
          onClick={voidAsync(() => query.refetch())}
          disabled={query.isFetching}
          className="w-fit"
        >
          <RefreshCw className="me-2 h-4 w-4" /> {t("factory-sales.retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <div className="border-b bg-card/40 px-3 py-3 sm:px-5">
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 rounded-lg"
          onClick={back}
          data-testid="button-v5-create-back"
        >
          <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" /> {t("factory-sales.stockAllocation")}
        </Button>
      </div>
      <div className="min-w-0 flex-1">
        <CreateProformaV5Drawer open onClose={back} articleRows={articleRows} onSuccess={back} />
      </div>
    </div>
  );
}
