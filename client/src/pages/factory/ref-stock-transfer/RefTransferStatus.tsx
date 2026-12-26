import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import type { FactoryTransferReceipt } from "@shared/factoryRefStockTransfer";
import type { FactoryLostBatchReceipt } from "@shared/factoryLostBales";
import type { ExportRows } from "./refTransferShared";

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
  return (
    <>
      {busy && (
        <p role="status" className="text-sm">
          Processing…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      {posted && (
        <p role="status" className="rounded-md border p-3 text-sm">
          Completed: {posted.items.length} bales moved from {posted.sourceLocationName} to{" "}
          {posted.destinationLocationName}. Voucher {posted.voucherNumber}
        </p>
      )}
      {postedLost && (
        <div role="status" className="rounded-md border p-3 text-sm">
          {postedLost.items.length} bales marked LOST. Book inventory value retained. Record {postedLost.voucherNumber}
          <Button
            className="ms-2"
            size="sm"
            variant="outline"
            onClick={() => exportRows(postedLost.voucherNumber, postedLost.items)}
          >
            Excel
          </Button>
        </div>
      )}
    </>
  );
}
