import { ErrorText } from "@/components/error-help/ErrorText";
import { useMemo } from "react";
import { useLocation, useParams, useSearch } from "wouter";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import EditProformaV5Drawer from "./EditProformaV5Drawer";
import { toFactoryProformaAllocationArticles } from "@/lib/factoryAllocationReadModel";
import { invoicingProformaReturnPath } from "@/lib/factoryProformaEditRoutes";
import { voidAsync } from "@/lib/voidAsync";
import { useEditProformaAllocation } from "./useProformaPageAllocation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

function editProformaReturnPath({
  fromInvoicing,
  validId,
  proformaId,
  customerId,
}: {
  fromInvoicing: boolean;
  validId: boolean;
  proformaId: number;
  customerId: string | null;
}) {
  if (fromInvoicing) return invoicingProformaReturnPath(validId ? proformaId : null, customerId);
  return validId ? `/factory/stock-allocation-v5?proformaId=${proformaId}` : "/factory/stock-allocation-v5";
}

function EditProformaBackHeader({ back, fromInvoicing }: { back: () => void; fromInvoicing: boolean }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" onClick={back}>
        <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" />{" "}
        {fromInvoicing ? t("factory-sales.backToInvoicing") : t("factory-sales.backToStockAllocation")}
      </Button>
      <PageHeader title={t("factory-sales.editProforma")} />
    </div>
  );
}

/** Full-page V5 proforma editor, using the complete unfiltered allocation snapshot. */
export default function FactoryStockAllocationV5EditProforma() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { id } = useParams<{ id: string }>();
  const proformaId = Number(id);
  const validId = /^[1-9]\d*$/.test(id ?? "") && Number.isSafeInteger(proformaId);
  const [location, navigate] = useLocation();
  const search = useSearch();
  const fromInvoicing = location.startsWith("/factory/invoicing/proformas/");
  const customerId = new URLSearchParams(search).get("customerId");
  // View Only / Create Only roles never edit an existing proforma.
  const recordChanges = useExistingRecordChangeAccess();
  const back = () => navigate(editProformaReturnPath({ fromInvoicing, validId, proformaId, customerId }));

  const query = useEditProformaAllocation(proformaId, validId && recordChanges.allowed);
  const articleRows = useMemo(() => toFactoryProformaAllocationArticles(query.data?.rows ?? []), [query.data?.rows]);

  if (!recordChanges.allowed) {
    return (
      <div className="flex h-full flex-col gap-4 p-4" data-testid="page-v5-edit-denied">
        <EditProformaBackHeader back={back} fromInvoicing={fromInvoicing} />
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <AlertTriangle className="h-4 w-4" />
          {recordChanges.reason}
        </p>
      </div>
    );
  }

  if (!validId || query.isError) {
    return (
      <div className="flex h-full flex-col gap-4 p-4" data-testid="page-v5-edit-error">
        <EditProformaBackHeader back={back} fromInvoicing={fromInvoicing} />
        <ErrorText role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          {validId ? query.error?.message : t("factory-sales.invalidProformaId")}
        </ErrorText>
        {validId && <RetryButton query={query} />}
      </div>
    );
  }

  if (query.isPending) {
    return (
      <div className="flex h-full items-center justify-center" data-testid="page-v5-edit-loading">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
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
          data-testid="button-v5-edit-back"
        >
          <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" />{" "}
          {fromInvoicing ? t("factory-sales.invoicingProformas") : t("factory-sales.stockAllocation")}
        </Button>
      </div>
      <div className="min-w-0 flex-1">
        <EditProformaV5Drawer open onClose={back} onSuccess={back} proformaId={proformaId} articleRows={articleRows} />
      </div>
    </div>
  );
}

function RetryButton({ query }: { query: ReturnType<typeof useEditProformaAllocation> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button variant="outline" onClick={voidAsync(() => query.refetch())} disabled={query.isFetching} className="w-fit">
      <RefreshCw className="me-2 h-4 w-4" /> {t("factory-sales.retry")}
    </Button>
  );
}
