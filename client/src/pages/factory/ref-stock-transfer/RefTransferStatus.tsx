import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import type { FactoryTransferReceipt } from "@shared/factoryRefStockTransfer";
import type { FactoryLostBatchReceipt } from "@shared/factoryLostBales";
import type { ExportRows } from "./refTransferShared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

/** Progress, error and completion banners under the REF transfer form. */
export function RefTransferStatus({
  busy,
  error,
  posted,
  postedLost,
  exportRows,
}: {
  busy: boolean;
  error: string;
  posted: FactoryTransferReceipt | null;
  postedLost: FactoryLostBatchReceipt | null;
  exportRows: ExportRows;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {busy && (
        <p role="status" className="text-sm">
          {t("factory-stock.processing2")}
        </p>
      )}
      {error && (
        <ErrorText role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
          {error}
        </ErrorText>
      )}
      {posted && (
        <p role="status" className="rounded-md border p-3 text-sm">
          {tNode("factory-stock.completedBalesMovedFrom", {
            count: posted.items.length,
            sourceLocationName: posted.sourceLocationName,
            destinationLocationName: posted.destinationLocationName,
            voucherNumber: posted.voucherNumber,
          })}
        </p>
      )}
      {postedLost && (
        <div role="status" className="rounded-md border p-3 text-sm">
          {tNode("factory-stock.balesMarkedLostBook", {
            count: postedLost.items.length,
            voucherNumber: postedLost.voucherNumber,
          })}
          <Button
            className="ms-2"
            size="sm"
            variant="outline"
            onClick={() => exportRows(postedLost.voucherNumber, postedLost.items)}
          >
            {t("factory-stock.excel")}
          </Button>
        </div>
      )}
    </>
  );
}
