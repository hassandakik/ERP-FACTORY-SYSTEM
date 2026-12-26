import { ErrorText } from "@/components/error-help/ErrorText";
import { formatFixed } from "@/lib/format";
import { voidAsync } from "@shared/voidAsync";
import { renderInvoiceSearch } from "./renderInvoiceSearch";
import { useMemo, useRef, useState } from "react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import FinalizedSaleReturnImport from "./FinalizedSaleReturnImport";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useFactoryFinalizedSaleReturnsState } from "./useFactoryFinalizedSaleReturnsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";

export default function FactoryFinalizedSaleReturns() {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const model = useFactoryFinalizedSaleReturnsState();
  const confirmingReturn = useRef(false);
  const { detail } = model;

  const { historySearch, setHistorySearch, setHistoryPage, filteredHistory, historyPages, currentHistoryPage } =
    useReturnHistory(model);
  return (
    <div className="space-y-5" data-testid="finalized-sale-returns">
      <div>
        <h2 className="text-lg font-semibold">{model.copy.title}</h2>
        <p className="text-sm text-muted-foreground">{model.copy.subtitle}</p>
      </div>
      <FinalizedSaleReturnImport />
      {renderInvoiceSearch(model)}

      {detail && (
        <div className="space-y-4 rounded border p-4">
          <h3 className="font-semibold">
            {detail.order.invoiceNumber} · {detail.order.containerNumber || model.copy.noContainer}
          </h3>
          <p className="text-sm">
            {model.copy.currentInvoice} {formatFixed(detail.order.grandTotal)} · {detail.order.totalQtyBales}{" "}
            {model.copy.bales}
          </p>
          {detail.blockedReason && <p className="font-semibold text-destructive">{detail.blockedReason}</p>}
          {model.groups.map((group) => {
            const available = group.bales.filter((b) => ["SOLD", "IN_STOCK"].includes(b.status));
            const all = available.length > 0 && available.every((b) => model.selected.includes(b.baleId));
            return (
              <div key={group.code + group.name} className="rounded border">
                <label className="flex items-center gap-2 bg-muted/40 p-3 text-sm font-semibold">
                  <Checkbox
                    checked={all}
                    disabled={!!detail.blockedReason || available.length === 0}
                    onCheckedChange={(checked) =>
                      model.setSelected((old) =>
                        checked
                          ? [...new Set([...old, ...available.map((b) => b.baleId)])]
                          : old.filter((id) => !available.some((b) => b.baleId === id))
                      )
                    }
                  />
                  {group.name} · {group.code} · {group.bales.length} {model.copy.onInvoice}
                  <span className="ms-auto">
                    {available.filter((b) => model.selected.includes(b.baleId)).length} {model.copy.selected}
                  </span>
                </label>
                {group.bales.map((bale) => (
                  <label
                    key={bale.baleId}
                    className="flex cursor-pointer flex-wrap items-center gap-3 border-t p-2 text-sm"
                  >
                    <Checkbox
                      checked={model.selected.includes(bale.baleId)}
                      disabled={!!detail.blockedReason || !["SOLD", "IN_STOCK"].includes(bale.status)}
                      onCheckedChange={(checked) => model.toggleBale(bale.baleId, checked === true)}
                    />
                    <strong>{bale.referenceNumber}</strong>
                    <span>
                      {tNode("factory-setup.kg3", { priceUsed: formatFixed(bale.priceUsed), weightKg: bale.weightKg })}
                    </span>
                    <span className="ms-auto text-muted-foreground">
                      {bale.status === "IN_STOCK" ? model.copy.alreadyInStock : bale.status}
                    </span>
                  </label>
                ))}
              </div>
            );
          })}
          <p className="text-sm">
            <strong>{model.chosen.length}</strong> {model.copy.selectedBales} · {model.copy.historicalPrice}{" "}
            {formatFixed(model.priced)}. {model.copy.priceNote}
          </p>
          <Button
            onClick={voidAsync(async () => {
              if (confirmingReturn.current || model.mutation.isPending) return;
              confirmingReturn.current = true;
              try {
                if (
                  await confirmAction({
                    title: model.copy.apply,
                    description: model.copy.physicalConfirm,
                    details: [
                      { label: model.copy.selectedBales, value: model.chosen.length },
                      { label: model.copy.historicalPrice, value: formatFixed(model.priced) },
                    ],
                    tone: "warning",
                  })
                )
                  await model.mutation.mutateAsync({
                    orderId: model.orderId,
                    baleIds: model.chosen.map((bale) => bale.baleId),
                    expectedTotal: detail.order.grandTotal,
                  });
              } catch {
                /* The mutation reports errors through its existing toast. */
              } finally {
                confirmingReturn.current = false;
              }
            })}
            disabled={!!detail.blockedReason || model.chosen.length === 0 || model.mutation.isPending}
          >
            {model.mutation.isPending ? model.copy.posting : model.copy.apply}
          </Button>
          {model.result && (
            <p className="text-sm" role="status">
              {model.copy.posted} {model.result.quantity} {model.copy.returnedBales} · {model.copy.reducedBy}{" "}
              {formatFixed(model.result.customerCredit)}.
              {model.result.warning && <span className="block text-destructive">{model.result.warning}</span>}
            </p>
          )}
        </div>
      )}

      <div className="space-y-2 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{model.copy.history}</h3>
          {!model.historyQuery.isFetching &&
            !model.historyQuery.isError &&
            model.historyQuery.data &&
            renderSaleReturnsHistory(filteredHistory, model.copy)}
        </div>
        <Input
          aria-label={t("factory-setup.searchReturnHistory")}
          value={historySearch}
          onChange={(e) => {
            setHistorySearch(e.target.value);
            setHistoryPage(1);
          }}
          placeholder={t("factory-setup.searchAllReturnHistory")}
        />
        {model.historyQuery.isError && <RetryNote model={model} />}
        {model.historyQuery.isFetching && <p role="status">{t("factory-setup.loadingCompleteReturnHistory")}</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span>
            {tNode("factory-setup.matchingGroupsPage", {
              count: filteredHistory.length,
              currentHistoryPage,
              historyPages,
            })}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={currentHistoryPage <= 1}
            onClick={() => setHistoryPage(currentHistoryPage - 1)}
          >
            {t("factory-setup.previous")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={currentHistoryPage >= historyPages}
            onClick={() => setHistoryPage(currentHistoryPage + 1)}
          >
            {t("factory-setup.next")}
          </Button>
        </div>
        <div className="overflow-x-auto rounded border">
          <MobileCardsTable className="w-full min-w-[780px] text-start text-sm">
            <thead>
              <tr className="bg-muted/40">
                <th className="p-2">{model.copy.dateInvoice}</th>
                <th className="p-2">{model.copy.name}</th>
                <th className="p-2">{model.copy.articleCode}</th>
                <th className="p-2">{model.copy.totalRemoved}</th>
                <th className="p-2">{model.copy.references}</th>
                <th className="p-2">{model.copy.userReason}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredHistory.slice((currentHistoryPage - 1) * 100, currentHistoryPage * 100).map((row, index) => (
                <tr key={row.returnBatch + row.articleCode + index}>
                  <td className="p-2">
                    {new Date(row.returnedAt).toLocaleString()}
                    <div>
                      {row.invoiceNumber} / {row.containerNumber}
                    </div>
                  </td>
                  <td className="p-2">{row.productName}</td>
                  <td className="p-2">{row.articleCode}</td>
                  <td className="p-2 font-semibold">{row.quantity}</td>
                  <td className="p-2">{row.baleReferences}</td>
                  <td className="p-2">
                    {row.returnedBy}
                    <div className="text-muted-foreground">{row.reason}</div>
                  </td>
                </tr>
              ))}
              {!model.historyQuery.isFetching && !model.historyQuery.isError && filteredHistory.length === 0 && (
                <tr>
                  <td className="p-3 text-muted-foreground" colSpan={6}>
                    {model.copy.emptyHistory}
                  </td>
                </tr>
              )}
            </tbody>
          </MobileCardsTable>
        </div>
      </div>
    </div>
  );
}

function RetryNote({ model }: { model: ReturnType<typeof useFactoryFinalizedSaleReturnsState> }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <ErrorText role="alert" className="text-destructive">
      {model.historyQuery.error?.message}{" "}
      <Button variant="outline" size="sm" onClick={() => void model.historyQuery.refetch()}>
        {t("factory-setup.retry")}
      </Button>
    </ErrorText>
  );
}

function renderSaleReturnsHistory(
  filteredHistory: ReturnType<typeof useFactoryFinalizedSaleReturnsState>["history"],
  copy: ReturnType<typeof useFactoryFinalizedSaleReturnsState>["copy"]
) {
  return (
    <RowsExportMenu
      title={factorySetupText("factory-setup.saleReturnsHistory")}
      rows={filteredHistory}
      columns={[
        {
          header: copy.dateInvoice,
          value: (row) =>
            new Date(row.returnedAt).toLocaleString() + " " + row.invoiceNumber + " / " + row.containerNumber,
        },
        { header: copy.name, value: (row) => row.productName },
        { header: copy.articleCode, value: (row) => row.articleCode },
        { header: copy.totalRemoved, value: (row) => row.quantity, type: "number" },
        { header: copy.references, value: (row) => row.baleReferences },
        { header: copy.userReason, value: (row) => [row.returnedBy, row.reason].filter(Boolean).join(" — ") },
      ]}
      resource="factory.customer_orders"
      data-testid="button-export-sale-returns-history"
    />
  );
}

function useReturnHistory(model: ReturnType<typeof useFactoryFinalizedSaleReturnsState>) {
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const filteredHistory = useMemo(
    () =>
      model.history.filter((row) =>
        [
          row.invoiceNumber,
          row.containerNumber,
          row.articleCode,
          row.productName,
          row.baleReferences,
          row.returnedBy,
          row.reason,
          row.returnedAt,
          row.quantity,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(historySearch.trim().toLowerCase())
        )
      ),
    [model.history, historySearch]
  );
  const historyPages = Math.max(1, Math.ceil(filteredHistory.length / 100));
  const currentHistoryPage = Math.min(historyPage, historyPages);
  return { historySearch, setHistorySearch, setHistoryPage, filteredHistory, historyPages, currentHistoryPage };
}
