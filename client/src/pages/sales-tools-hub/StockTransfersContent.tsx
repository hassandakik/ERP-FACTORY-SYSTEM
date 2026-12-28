import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./StockTransfers.tsx
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowRight, ExternalLink, Pencil } from "lucide-react";
import { ErpListTable } from "@/erp-core";
import { type StockTransferRow, useStockTransfersState } from "./useStockTransfersState";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesToolsHubCatalog } from "@/i18n/catalog/sales-tools-hub";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";
import { shellText } from "@/i18n/catalog/shell";

export function StockTransfersContent({
  filtered,
  formatAmount,
  formatVoucherDate,
  hideVoucherNotes,
  openVoucher,
  recordChanges,
  selectedCompany,
  startEdit,
}: Pick<
  ReturnType<typeof useStockTransfersState>,
  | "filtered"
  | "formatAmount"
  | "formatVoucherDate"
  | "hideVoucherNotes"
  | "openVoucher"
  | "recordChanges"
  | "selectedCompany"
  | "startEdit"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(salesToolsHubCatalog);
  const total = formatAmount(sumRows(filtered, (transfer) => transfer.totalAmount));
  function renderActions(t: (typeof filtered)[number]) {
    return (
      <>
        {" "}
        {recordChanges.allowed && (
          <Button
            size="icon"
            variant="ghost"
            title={mt("sales-tools-hub.editNotes")}
            onClick={() => startEdit(t)}
            data-testid={`button-edit-mobile-${t.transferId}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          title={mt("sales-tools-hub.openVoucher")}
          onClick={() => openVoucher(t.voucherId)}
          data-testid={`button-open-mobile-${t.transferId}`}
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </>
    );
  }
  return (
    <>
      {/* Desktop table */}
      <div className="hidden md:block phone-land:hidden border rounded-xl overflow-hidden">
        <div className="table-responsive">
          <ErpListTable
            pageKey="stock-transfers"
            companyId={selectedCompany?.id}
            scrollLabel={mt("sales-tools-hub.stockTransferHistory")}
          >
            <TransfersTableHeader hideVoucherNotes={hideVoucherNotes} />
            <TableBody>
              {filtered.map((t) => (
                <TableRow
                  key={t.transferId}
                  className="hover-elevate cursor-pointer"
                  onClick={() => openVoucher(t.voucherId)}
                  data-testid={`row-transfer-${t.transferId}`}
                >
                  {!hideVoucherNotes && (
                    <TableCell className="font-mono text-sm font-medium whitespace-nowrap">{t.voucherNumber}</TableCell>
                  )}
                  <TableCell className="whitespace-nowrap text-sm">{formatVoucherDate(t.voucherDate)}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span className="flex items-center gap-1.5">
                      <span>{t.sourceLocationName}</span>
                      <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                      <span>{t.destinationLocationName}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-sm max-w-52">
                    <TooltipProvider>
                      {(t.stockItemNames ?? []).length === 0 ? (
                        <span className="text-muted-foreground/50 italic">—</span>
                      ) : (t.stockItemNames ?? []).length <= 2 ? (
                        <span>{(t.stockItemNames ?? []).join(", ")}</span>
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="cursor-default underline decoration-dotted underline-offset-2">
                              {(t.stockItemNames ?? [])[0]}{" "}
                              <span className="text-muted-foreground text-xs">
                                {mtNode("sales-tools-hub.more", { value: (t.stockItemNames ?? []).length - 1 })}
                              </span>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">
                            <ul className="text-xs space-y-0.5">
                              {(t.stockItemNames ?? []).map((n, i) => (
                                <li key={i}>{n}</li>
                              ))}
                            </ul>
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </TooltipProvider>
                  </TableCell>
                  <TableCell className="text-end font-mono text-sm tabular-nums whitespace-nowrap">
                    {formatAmount(t.totalAmount)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={t.inventoryApplied ? "default" : "secondary"} className="text-xs whitespace-nowrap">
                      {t.inventoryApplied ? mt("sales-tools-hub.applied") : mt("sales-tools-hub.pending")}
                    </Badge>
                  </TableCell>
                  {!hideVoucherNotes && (
                    <TableCell className="max-w-44 text-sm text-muted-foreground truncate">
                      {t.notes || <span className="italic text-muted-foreground/40">—</span>}
                    </TableCell>
                  )}
                  <TableCell className="text-end">
                    <StopRowActivation className="flex items-center justify-end gap-1">
                      {recordChanges.allowed && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title={mt("sales-tools-hub.editNotes")}
                          onClick={() => startEdit(t)}
                          data-testid={`button-edit-${t.transferId}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        title={mt("sales-tools-hub.openVoucher")}
                        onClick={() => openVoucher(t.voucherId)}
                        data-testid={`button-open-${t.transferId}`}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </StopRowActivation>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableTotals labelSpan={hideVoucherNotes ? 3 : 4} totals={[total]} trailing={hideVoucherNotes ? 2 : 3} />
          </ErpListTable>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden phone-land:block space-y-2">
        {filtered.map((t) => {
          const showDetails = Boolean(t.stockItemNames?.length || (!hideVoucherNotes && t.notes));
          return (
            <div
              key={t.transferId}
              className="border rounded-xl p-3 cursor-pointer"
              {...activationProps(() => openVoucher(t.voucherId), { role: null })}
              data-testid={`card-transfer-${t.transferId}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {!hideVoucherNotes && (
                    <div className="font-mono text-xs font-medium text-muted-foreground mb-0.5">{t.voucherNumber}</div>
                  )}
                  <div className="flex items-center gap-1 text-sm font-medium flex-wrap">
                    <span>{t.sourceLocationName}</span>
                    <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                    <span>{t.destinationLocationName}</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">{formatVoucherDate(t.voucherDate)}</div>
                </div>
                <div className="text-end shrink-0">
                  <div className="font-mono text-sm font-medium">{formatAmount(t.totalAmount)}</div>
                  <TransferStatusBadges t={t} />
                </div>
              </div>
              {showDetails && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="text-xs text-muted-foreground truncate">
                    {(t.stockItemNames ?? []).join(", ")}
                    {!hideVoucherNotes && t.notes && <span className="ms-1 italic">{t.notes}</span>}
                  </div>
                  <StopRowActivation className="flex items-center gap-1 shrink-0">{renderActions(t)}</StopRowActivation>
                </div>
              )}
              {!showDetails && (
                <StopRowActivation className="mt-2 flex justify-end">
                  <div className="flex items-center gap-1">{renderActions(t)}</div>
                </StopRowActivation>
              )}
            </div>
          );
        })}
        <div className="flex justify-between rounded-xl border bg-muted p-3 text-sm font-semibold" data-table-totals="">
          <span>{shellText("shell.total")}</span>
          <span className="tabular-nums">{total}</span>
        </div>
      </div>
    </>
  );
}

function TransfersTableHeader({ hideVoucherNotes }: { hideVoucherNotes: boolean }) {
  return (
    <TableHeader>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        {!hideVoucherNotes && <TableHead className="text-xs whitespace-nowrap">{uiLabel("voucher")}</TableHead>}
        <TableHead className="text-xs whitespace-nowrap">{uiLabel("date")}</TableHead>
        <TableHead className="text-xs whitespace-nowrap">{uiLabel("route")}</TableHead>
        <TableHead className="text-xs whitespace-nowrap">{uiLabel("items")}</TableHead>
        <TableHead className="text-xs whitespace-nowrap text-end">{uiLabel("total")}</TableHead>
        <TableHead className="text-xs whitespace-nowrap">{uiLabel("status")}</TableHead>
        {!hideVoucherNotes && <TableHead className="text-xs whitespace-nowrap">{uiLabel("notes")}</TableHead>}
        <TableHead className="text-xs whitespace-nowrap text-end">{uiLabel("actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function TransferStatusBadges({ t }: { t: StockTransferRow }) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  return (
    <div className="flex items-center justify-end gap-1 mt-1">
      {t.itemCount > 0 && (
        <span className="text-xs text-muted-foreground" data-testid={`text-item-count-mobile-${t.transferId}`}>
          {t.itemCount} {t.itemCount === 1 ? mt("sales-tools-hub.item") : mt("sales-tools-hub.items2")}
        </span>
      )}
      <Badge variant={t.inventoryApplied ? "default" : "secondary"} className="text-xs">
        {t.inventoryApplied ? mt("sales-tools-hub.applied") : mt("sales-tools-hub.pending")}
      </Badge>
    </div>
  );
}
