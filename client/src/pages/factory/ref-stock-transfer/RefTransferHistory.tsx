import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";
import type { FactoryTransferReceipt } from "@shared/factoryRefStockTransfer";
import { REF_TRANSFER_BASE, type ExportRows } from "./refTransferShared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const statusOf = (item: FactoryTransferReceipt) =>
  item.reversed
    ? factoryStockText("factory-stock.reversed")
    : item.reversalOf
      ? factoryStockText("factory-stock.reversal")
      : factoryStockText("factory-stock.completed");

function HistoryEntry({
  item,
  busy,
  open,
  onToggle,
  exportRows,
  onReverse,
}: {
  item: FactoryTransferReceipt;
  busy: boolean;
  open: boolean;
  onToggle: () => void;
  exportRows: ExportRows;
  onReverse: (item: FactoryTransferReceipt) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="rounded-md border p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">
            {item.sourceLocationName} → {item.destinationLocationName}
          </div>
          <div className="text-xs text-muted-foreground break-all">
            {tNode("factory-stock.bales10", {
              businessDate: item.businessDate,
              count: item.items.length,
              statusOf: statusOf(item),
              voucherNumber: item.voucherNumber,
            })}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onToggle}>
            {t("factory-stock.details")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportRows(item.voucherNumber, item.items)}>
            {t("factory-stock.excel")}
          </Button>
          {!item.reversed && !item.reversalOf && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onReverse(item)}>
              {t("factory-stock.reverse")}
            </Button>
          )}
        </div>
      </div>
      {open && (
        <div className="space-y-2">
          <p className="text-sm">
            {item.createdBy} · {item.notes}
          </p>
          <div className="max-h-60 overflow-auto rounded border p-2 text-sm">
            {item.items.map((row) => (
              <div key={row.reference}>
                {tNode("factory-stock.kg13", {
                  reference: row.reference,
                  articleCode: row.articleCode,
                  productName: row.productName,
                  weightKg: row.weightKg,
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function RefTransferHistory({
  companyId,
  busy,
  exportRows,
  onReverse,
}: {
  companyId: number;
  busy: boolean;
  exportRows: ExportRows;
  onReverse: (item: FactoryTransferReceipt) => void;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [expanded, setExpanded] = useState<string | null>(null);
  const history = useQuery<FactoryTransferReceipt[]>({
    queryKey: [REF_TRANSFER_BASE, companyId],
    queryFn: async () => (await apiRequest("GET", REF_TRANSFER_BASE + "?expectedCompanyId=" + companyId)).json(),
    retry: false,
    staleTime: 0,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("factory-stock.transferHistory")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("factory-stock.latest100TransfersAnd")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {history.isLoading && <p>{t("factory-stock.loadingHistory2")}</p>}
        {history.isError && (
          <Button variant="outline" onClick={() => void history.refetch()}>
            {t("factory-stock.retryHistory")}
          </Button>
        )}
        {history.data?.length === 0 && (
          <p className="text-muted-foreground text-sm">{t("factory-stock.noRefTransfersYet")}</p>
        )}
        {history.data?.map((item) => (
          <HistoryEntry
            key={item.voucherNumber}
            item={item}
            busy={busy}
            open={expanded === item.voucherNumber}
            onToggle={() => setExpanded(expanded === item.voucherNumber ? null : item.voucherNumber)}
            exportRows={exportRows}
            onReverse={onReverse}
          />
        ))}
      </CardContent>
    </Card>
  );
}
