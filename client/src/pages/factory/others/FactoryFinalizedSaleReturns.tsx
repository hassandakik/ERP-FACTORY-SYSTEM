import { useMemo, useState } from "react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import FinalizedSaleReturnImport from "./FinalizedSaleReturnImport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useFactoryFinalizedSaleReturnsState } from "./useFactoryFinalizedSaleReturnsState";
import { formatNumber } from "@/lib/format/numbers";

const fmt = (value: string | number) =>
  formatNumber(Number(value || 0), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function FactoryFinalizedSaleReturns() {
  const {
    copy,
    search,
    setSearch,
    setOrderId,
    orderId,
    setSelected,
    selected,
    reason,
    setReason,
    setConfirmed,
    confirmed,
    setResult,
    result,
    invoices,
    detail,
    history,
    historyQuery,
    groups,
    chosen,
    priced,
    mutation,
    toggleBale,
  } = useFactoryFinalizedSaleReturnsState();

  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const filteredHistory = useMemo(() => history.filter(row => [row.invoiceNumber, row.containerNumber, row.articleCode, row.productName, row.baleReferences, row.returnedBy, row.reason, row.returnedAt, row.quantity].some(value => String(value ?? "").toLowerCase().includes(historySearch.trim().toLowerCase()))), [history, historySearch]);
  const historyPages = Math.max(1, Math.ceil(filteredHistory.length / 100));
  const currentHistoryPage = Math.min(historyPage, historyPages);
  return (
    <div className="space-y-5" data-testid="finalized-sale-returns">
      <div>
        <h2 className="text-lg font-semibold">{copy.title}</h2>
        <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
      </div>
      <FinalizedSaleReturnImport />
      <div className="space-y-2">
        <Label htmlFor="return-invoice-search">{copy.searchLabel}</Label>
        <Input
          id="return-invoice-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={copy.searchPlaceholder}
        />
        <div className="max-h-48 overflow-auto rounded border">
          {invoices.length === 0 && <p className="p-3 text-sm text-muted-foreground">{copy.noInvoices}</p>}
          {invoices.map((invoice) => (
            <button
              key={invoice.id}
              type="button"
              onClick={() => {
                setOrderId(invoice.id);
                setSelected([]);
                setConfirmed(false);
                setResult(null);
              }}
              className={
                "flex w-full justify-between gap-2 border-b p-3 text-start text-sm hover:bg-muted " +
                (invoice.id === orderId ? "bg-muted font-semibold" : "")
              }
            >
              <span>
                {invoice.invoiceNumber} · {invoice.containerNumber || copy.noContainer} ·{" "}
                {invoice.customerName || copy.customer}
              </span>
              <span className="shrink-0">
                {invoice.quantity} {copy.bales} · {fmt(invoice.grandTotal)}
              </span>
            </button>
          ))}
        </div>
      </div>

      {detail && (
        <div className="space-y-4 rounded border p-4">
          <h3 className="font-semibold">
            {detail.order.invoiceNumber} · {detail.order.containerNumber || copy.noContainer}
          </h3>
          <p className="text-sm">
            {copy.currentInvoice} {fmt(detail.order.grandTotal)} · {detail.order.totalQtyBales} {copy.bales}
          </p>
          {detail.blockedReason && <p className="font-semibold text-destructive">{detail.blockedReason}</p>}
          {groups.map((group) => {
            const available = group.bales.filter((b) => ["SOLD", "IN_STOCK"].includes(b.status));
            const all = available.length > 0 && available.every((b) => selected.includes(b.baleId));
            return (
              <div key={group.code + group.name} className="rounded border">
                <label className="flex items-center gap-2 bg-muted/40 p-3 text-sm font-semibold">
                  <Checkbox
                    checked={all}
                    disabled={!!detail.blockedReason || available.length === 0}
                    onCheckedChange={(checked) =>
                      setSelected((old) =>
                        checked
                          ? [...new Set([...old, ...available.map((b) => b.baleId)])]
                          : old.filter((id) => !available.some((b) => b.baleId === id))
                      )
                    }
                  />
                  {group.name} · {group.code} · {group.bales.length} {copy.onInvoice}
                  <span className="ms-auto">
                    {available.filter((b) => selected.includes(b.baleId)).length} {copy.selected}
                  </span>
                </label>
                {group.bales.map((bale) => (
                  <label
                    key={bale.baleId}
                    className="flex cursor-pointer flex-wrap items-center gap-3 border-t p-2 text-sm"
                  >
                    <Checkbox
                      checked={selected.includes(bale.baleId)}
                      disabled={!!detail.blockedReason || !["SOLD", "IN_STOCK"].includes(bale.status)}
                      onCheckedChange={(checked) => toggleBale(bale.baleId, checked === true)}
                    />
                    <strong>{bale.referenceNumber}</strong>
                    <span>
                      {fmt(bale.priceUsed)} · {bale.weightKg} kg
                    </span>
                    <span className="ms-auto text-muted-foreground">
                      {bale.status === "IN_STOCK" ? copy.alreadyInStock : bale.status}
                    </span>
                  </label>
                ))}
              </div>
            );
          })}
          <p className="text-sm">
            <strong>{chosen.length}</strong> {copy.selectedBales} · {copy.historicalPrice} {fmt(priced)}.{" "}
            {copy.priceNote}
          </p>
          <Label htmlFor="return-sale-reason">{copy.reason}</Label>
          <Textarea
            id="return-sale-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={copy.reasonPlaceholder}
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
            {copy.physicalConfirm}
          </label>
          <Button
            onClick={() => mutation.mutate()}
            disabled={
              !!detail.blockedReason ||
              chosen.length === 0 ||
              reason.trim().length < 5 ||
              !confirmed ||
              mutation.isPending
            }
          >
            {mutation.isPending ? copy.posting : copy.apply}
          </Button>
          {result && (
            <p className="text-sm" role="status">
              {copy.posted} {result.quantity} {copy.returnedBales} · {copy.reducedBy} {fmt(result.customerCredit)}.
              {result.warning && <span className="block text-destructive">{result.warning}</span>}
            </p>
          )}
        </div>
      )}

      <div className="space-y-2 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{copy.history}</h3>
          {!historyQuery.isFetching && !historyQuery.isError && historyQuery.data && renderSaleReturnsHistory(filteredHistory, copy)}
        </div>
        <Input aria-label="Search return history" value={historySearch} onChange={e => { setHistorySearch(e.target.value); setHistoryPage(1); }} placeholder="Search all return history" />
        {historyQuery.isError && <p role="alert" className="text-destructive">{historyQuery.error?.message} <Button variant="outline" size="sm" onClick={() => void historyQuery.refetch()}>Retry</Button></p>}
        {historyQuery.isFetching && <p role="status">Loading complete return history…</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs"><span>{filteredHistory.length} matching groups · Page {currentHistoryPage} / {historyPages}</span><Button size="sm" variant="outline" disabled={currentHistoryPage <= 1} onClick={() => setHistoryPage(currentHistoryPage - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={currentHistoryPage >= historyPages} onClick={() => setHistoryPage(currentHistoryPage + 1)}>Next</Button></div>
        <div className="overflow-x-auto rounded border">
          <MobileCardsTable className="w-full min-w-[780px] text-start text-sm">
            <thead>
              <tr className="bg-muted/40">
                <th className="p-2">{copy.dateInvoice}</th>
                <th className="p-2">{copy.name}</th>
                <th className="p-2">{copy.articleCode}</th>
                <th className="p-2">{copy.totalRemoved}</th>
                <th className="p-2">{copy.references}</th>
                <th className="p-2">{copy.userReason}</th>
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
              {!historyQuery.isFetching && !historyQuery.isError && filteredHistory.length === 0 && (
                <tr>
                  <td className="p-3 text-muted-foreground" colSpan={6}>
                    {copy.emptyHistory}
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

function renderSaleReturnsHistory(
  filteredHistory: ReturnType<typeof useFactoryFinalizedSaleReturnsState>["history"],
  copy: ReturnType<typeof useFactoryFinalizedSaleReturnsState>["copy"]
) {
  return (
    <RowsExportMenu
      title="Sale Returns History"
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
