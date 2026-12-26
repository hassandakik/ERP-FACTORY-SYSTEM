// Extracted from ./ProformaCard.tsx
import { BookmarkCheck, Pencil, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { invoicingProformaEditPath } from "@/lib/factoryProformaEditRoutes";
import type { Proforma, ProformaLine } from "./types";
import { ProformaLinesTable } from "./ProformaLinesTable";
import type { FactoryRecordChangeAccess } from "../invoice-detail-bilingual/factoryRecordChangeAccess";
import type { useToast } from "@/hooks/use-toast";
import { downloadFactoryPdf } from "../shared/downloadFactoryPdf";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export interface ProformaMutationLike<TArgs> {
  isPending: boolean;
  mutate: (args: TArgs) => void;
}

export function ProformaCardDetails({
  canEdit,
  onAssignDestination,
  proforma,
  onAddLine,
  navigate,
  customerId,
  saveAgreedPricesMutation,
  recordChanges,
  recordChangeReason,
  applyAgreedPricesMutation,
  applyCatalogPricesMutation,
  toast,
  displayLines,
  detailLoading,
  detailError,
  onDetailRefetch,
  hideProformaPrice,
  formatAmount,
  inlineQtyLineId,
  inlineQtyValue,
  onInlineQtyValueChange,
  onInlineQtyEdit,
  onInlineQtyCancel,
  commitInlineQty,
  onEditLine,
  setPendingDelete,
  deleteLineMutation,
  totalQty,
  totalWeight,
  totalAmount,
}: {
  canEdit: boolean;
  onAssignDestination: (proforma: Proforma) => void;
  proforma: Proforma;
  onAddLine: () => void;
  navigate: (path: string) => void;
  customerId: string | number | null;
  saveAgreedPricesMutation: ProformaMutationLike<number>;
  recordChanges: FactoryRecordChangeAccess;
  recordChangeReason: string | undefined;
  applyAgreedPricesMutation: ProformaMutationLike<number>;
  applyProductionPricesMutation: ProformaMutationLike<number>;
  applyCatalogPricesMutation: ProformaMutationLike<number>;
  toast: ReturnType<typeof useToast>["toast"];
  displayLines: ProformaLine[];
  detailLoading: boolean;
  detailError: boolean;
  onDetailRefetch: () => void;
  hideProformaPrice: boolean;
  formatAmount: (amount: number | string | null | undefined) => string;
  inlineQtyLineId: number | null;
  inlineQtyValue: string;
  onInlineQtyValueChange: (value: string) => void;
  onInlineQtyEdit: (lineId: number, currentQuantity: number) => void;
  onInlineQtyCancel: () => void;
  commitInlineQty: (lineId: number) => void;
  onEditLine: (line: ProformaLine) => void;
  setPendingDelete: (action: (() => void) | null) => void;
  deleteLineMutation: ProformaMutationLike<number>;
  totalQty: number;
  totalWeight: number;
  totalAmount: number;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-blue-500/[0.06] px-4 py-3 dark:bg-blue-500/10 sm:px-5">
        {canEdit && <ChangeDestinationButton onAssignDestination={onAssignDestination} proforma={proforma} />}
        {canEdit && (
          <Button
            size="sm"
            className="h-9 rounded-xl bg-blue-600 px-4 font-semibold text-white shadow-sm shadow-violet-500/20 hover:bg-blue-500 "
            onClick={onAddLine}
            data-testid={`button-add-line-${proforma.id}`}
          >
            <Plus className="me-1.5 h-3.5 w-3.5" />
            {t("factory-sales.addItem")}
          </Button>
        )}
        {canEdit && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(invoicingProformaEditPath(proforma.id, customerId))}
            className="h-9 rounded-xl border-border/70 bg-background/70 px-3 shadow-sm"
            data-testid={`button-edit-in-allocation-${proforma.id}`}
          >
            <Pencil className="me-1.5 h-3.5 w-3.5" />
            {t("factory-sales.editInStockAllocation")}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => saveAgreedPricesMutation.mutate(proforma.id)}
          disabled={saveAgreedPricesMutation.isPending || !proforma.destination || !recordChanges.allowed}
          className="h-9 rounded-xl border-border/70 bg-background/70 px-3 shadow-sm"
          data-testid={`button-save-agreed-prices-${proforma.id}`}
          title={
            recordChangeReason ??
            (proforma.destination
              ? t("factory-sales.saveTheseAsAgreed", { destination: String(proforma.destination) })
              : t("factory-sales.assignADestinationFirst"))
          }
        >
          <BookmarkCheck className="me-1.5 h-3.5 w-3.5" />
          {t("factory-sales.saveAsAgreedPrices")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => applyAgreedPricesMutation.mutate(proforma.id)}
          disabled={applyAgreedPricesMutation.isPending || !proforma.destination || !recordChanges.allowed}
          className="h-9 rounded-xl border-border/70 bg-background/70 px-3 shadow-sm"
          data-testid={`button-apply-agreed-prices-${proforma.id}`}
          title={
            recordChangeReason ??
            (proforma.destination
              ? t("factory-sales.applySavedAgreedPrices", { destination: String(proforma.destination) })
              : t("factory-sales.assignADestinationFirst"))
          }
        >
          <RefreshCw className="me-1.5 h-3.5 w-3.5" />
          {t("factory-sales.applySavedAgreedPrice")}
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => applyCatalogPricesMutation.mutate(proforma.id)}
          disabled={applyCatalogPricesMutation.isPending || !recordChanges.allowed}
          className="h-9 rounded-xl border-border/70 bg-background/70 px-3 shadow-sm"
          data-testid={`button-apply-selling-prices-${proforma.id}`}
          title={recordChangeReason ?? t("factory-sales.setAllLinePrices")}
        >
          {t("factory-sales.applySellingPrice")}
        </Button>
        <ReportExportMenu
          size="sm"
          className="h-9 rounded-xl border-border/70 bg-background/70 px-3 shadow-sm"
          data-testid={`button-export-proforma-${proforma.id}`}
          options={[
            {
              id: "excel",
              kind: "excel",
              label: t("factory-sales.exportExcel"),
              testId: `button-export-excel-${proforma.id}`,
              onSelect: async () => {
                try {
                  await downloadFromUrl(`/api/factory/customer-proformas/${proforma.id}/export/excel`, {
                    fileName: exportFileName(`proforma ${proforma.name || proforma.id}`, "xlsx"),
                  });
                } catch (error) {
                  toast({
                    title: t("factory-sales.exportFailed"),
                    description: error instanceof Error ? error.message : t("factory-sales.pleaseTryAgain"),
                    variant: "destructive",
                  });
                }
              },
            },
            {
              id: "pdf",
              kind: "pdf",
              label: t("factory-sales.exportPdf"),
              testId: `button-export-pdf-${proforma.id}`,
              onSelect: () =>
                downloadFactoryPdf(
                  `/api/factory/customer-proformas/${proforma.id}/export/pdf`,
                  `proforma ${proforma.name || proforma.id}`,
                  toast
                ),
            },
          ]}
        />
      </div>

      {/* Price lines table — lazy detail only after expansion */}
      <ProformaLinesTable
        proformaId={proforma.id}
        lines={displayLines}
        detailLoading={detailLoading}
        detailError={detailError}
        onDetailRefetch={onDetailRefetch}
        canEdit={canEdit}
        hideProformaPrice={hideProformaPrice}
        formatAmount={formatAmount}
        inlineQtyLineId={inlineQtyLineId}
        inlineQtyValue={inlineQtyValue}
        onInlineQtyValueChange={onInlineQtyValueChange}
        onInlineQtyEdit={onInlineQtyEdit}
        onInlineQtyCancel={onInlineQtyCancel}
        onCommitInlineQty={commitInlineQty}
        onEditLine={onEditLine}
        onDeleteLine={(line) => setPendingDelete(() => () => deleteLineMutation.mutate(line.id))}
        deleteLinePending={deleteLineMutation.isPending}
        totalQty={totalQty}
        totalWeight={totalWeight}
        totalAmount={totalAmount}
        onAddFirstLine={onAddLine}
      />
    </div>
  );
}

function ChangeDestinationButton({
  onAssignDestination,
  proforma,
}: {
  onAssignDestination: (proforma: Proforma) => void;
  proforma: Proforma;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => onAssignDestination(proforma)}
      className="h-9 rounded-xl border-border/70 bg-background/70 px-3 shadow-sm"
      data-testid={`button-link-proforma-destination-${proforma.id}`}
    >
      {proforma.destination ? t("factory-sales.changeDestination") : t("factory-sales.assignDestination")}
    </Button>
  );
}
