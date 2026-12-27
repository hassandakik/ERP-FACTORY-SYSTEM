import { formatUsd } from "@/lib/moneyDisplay";
// Extracted from ./FactoryPendingInvoiceVerify.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/page-state";
import { DataTable } from "@/components/ui/data-table";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

type PendingInvoiceProformaRow = {
  articleCode: string;
  productName: string;
  quantity: number;
  pricePerBale: string;
};

const PENDING_INVOICE_PROFORMA_DIALOG_COLUMNS: DataTableColumn<PendingInvoiceProformaRow>[] = [
  {
    id: "article",
    header: <FactorySalesMessage k="factory-sales.article" />,
    className: "font-mono text-sm",
    cell: (line) => line.articleCode,
  },
  {
    id: "product",
    header: <FactorySalesMessage k="factory-sales.product" />,
    className: "text-sm",
    cell: (line) => line.productName,
  },
  {
    id: "expectedQty",
    header: <FactorySalesMessage k="factory-sales.expectedQty" />,
    align: "end",
    className: "text-sm",
    cell: (line) => line.quantity,
  },
  {
    id: "priceBale",
    header: <FactorySalesMessage k="factory-sales.priceBale" />,
    align: "end",
    className: "text-sm font-medium",
    cell: (line) => formatUsd(parseFloat(line.pricePerBale) || 0, 0, 2),
  },
];

export function FactoryPendingInvoiceProformaDialog({
  showViewProformaDialog,
  setShowViewProformaDialog,
  activeProformaName,
  activeProformaId,
  viewedMasterProforma,
  proformaLines,
}: {
  showViewProformaDialog: boolean;
  setShowViewProformaDialog: Dispatch<SetStateAction<boolean>>;
  activeProformaName: string | null;
  activeProformaId: number | null;
  viewedMasterProforma:
    | {
        name: string;
        lines: Array<{ articleCode: string; productName: string; quantity: number; pricePerBale: string }>;
      }
    | undefined;
  proformaLines: { articleCode: string; productName: string; quantity: number; pricePerBale: string }[];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Dialog open={showViewProformaDialog} onOpenChange={setShowViewProformaDialog}>
      <DialogContent className="max-w-lg" data-testid="dialog-view-proforma">
        <DialogHeader>
          <DialogTitle>
            {activeProformaName
              ? t("factory-sales.proforma2", { activeProformaName: String(activeProformaName) })
              : t("factory-sales.linkedProforma")}
          </DialogTitle>
        </DialogHeader>
        {!activeProformaId ? (
          <p className="text-sm text-muted-foreground italic" data-testid="text-no-proforma-linked">
            {t("factory-sales.noProformaIsLinked")}
          </p>
        ) : !viewedMasterProforma ? (
          <LoadingState title={t("factory-sales.loadingOriginalProforma")} />
        ) : proformaLines.length === 0 ? (
          <p className="text-sm text-muted-foreground italic" data-testid="text-proforma-no-lines">
            {t("factory-sales.thisProformaHasNo")}
          </p>
        ) : (
          <div className="overflow-auto max-h-[60vh] max-sm:max-h-none max-sm:overflow-visible">
            <DataTable
              columns={PENDING_INVOICE_PROFORMA_DIALOG_COLUMNS}
              rows={proformaLines}
              rowKey={(_line, idx) => idx}
              rowProps={(line) => ({ "data-testid": `row-view-proforma-${line.articleCode}` })}
              data-testid="table-view-proforma"
            />
          </div>
        )}
        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={() => setShowViewProformaDialog(false)}
            data-testid="button-close-view-proforma"
          >
            {t("factory-sales.close2")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
