import { AlertTriangle, Loader2, Package, Save, Upload } from "lucide-react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "./components/StatusBadge";
import { AddItemDialogForm, Field, type ProfitModel } from "./AddItemDialogForm";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";

export function SupplierProfitCheckDialogs({ model }: { model: ProfitModel }) {
  return (
    <>
      <AddItemDialog model={model} />
      <ImportDialog model={model} />
      <ConfirmProformaDialog model={model} />
    </>
  );
}

function AddItemDialog({ model }: { model: ProfitModel }) {
  const reset = () => {
    model.setNewItemCode("");
    model.setNewItemName("");
    model.setNewItemGroupId("");
    model.setNewItemDubaiPrice("");
    model.setNewItemAvgSell("");
  };
  return <AddItemDialogForm model={model} reset={reset} />;
}

function ImportDialog({ model }: { model: ProfitModel }) {
  return (
    <Dialog
      open={model.showImportDialog}
      onOpenChange={(open) => {
        if (!open) {
          model.setShowImportDialog(false);
          model.setImportPreview(null);
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5" /> Import Items from Excel
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">Expected Excel format:</p>
            <p>Row 1 = headers. Supported column names (case-insensitive):</p>
            <ul className="list-disc list-inside space-y-0.5 ms-1">
              <li>
                <strong>Code</strong> (required) — item code from ERP
              </li>
              <li>
                <strong>Cost / Dubai / PO Price</strong> (optional) — overrides cost price
              </li>
              <li>
                <strong>Sell / Avg Price</strong> (optional) — overrides selling price
              </li>
              <li>
                <strong>Qty / Quantity</strong> (optional) — pre-fills order qty
              </li>
            </ul>
          </div>
          {model.importParsed.length > 0 && (
            <div className="text-sm text-muted-foreground">
              Parsed <strong className="text-foreground">{model.importParsed.length}</strong> code(s) from file.
            </div>
          )}
          {model.importLoading && (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
              Looking up items…
            </div>
          )}
          {model.importPreview && !model.importLoading && <ImportPreview model={model} />}
        </div>
        <DialogFooter className="gap-2 border-t pt-4">
          <Button
            variant="outline"
            onClick={() => {
              model.setShowImportDialog(false);
              model.setImportPreview(null);
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={model.handleConfirmImport}
            disabled={!model.importPreview || model.importPreview.rows.length === 0 || model.importLoading}
            data-testid="button-confirm-import"
          >
            <Upload className="w-4 h-4 me-2" />
            Add {model.importPreview?.rows.length ?? 0} Item(s) to Analysis
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportPreview({ model }: { model: ProfitModel }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const preview = model.importPreview;
  if (!preview) return null;
  return (
    <div className="space-y-3">
      {preview.notFound.length > 0 && (
        <div className="rounded-lg border border-warning-soft-border bg-warning-soft p-3">
          <p className="text-sm font-medium text-warning-soft-foreground mb-1">
            {preview.notFound.length} code(s) not found in ERP:
          </p>
          <p className="text-xs text-muted-foreground font-mono">{preview.notFound.join(", ")}</p>
        </div>
      )}
      {preview.rows.length > 0 ? (
        <div className="rounded-lg border overflow-hidden">
          <div className="overflow-x-auto">
            <MobileCardsTable className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 border-b">
                  {["Code", "Name", "Cost Price", "Avg Sell", "Profit", "Status"].map((heading) => (
                    <th
                      key={heading}
                      className={`${heading === "Name" || heading === "Code" ? "text-start" : heading === "Status" ? "text-center" : "text-end"} px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row, index) => {
                  const parsed = model.importParsed.find((item) => item.code.toLowerCase() === row.code.toLowerCase());
                  const costPrice = parsed?.costPrice ?? row.poPrice;
                  const sellPrice = parsed?.sellPrice ?? row.avgSellingPrice;
                  const profit = sellPrice != null && costPrice != null ? sellPrice - costPrice : null;
                  return (
                    <tr
                      key={row.stockItemId}
                      className={`border-b last:border-0 ${index % 2 === 1 ? "bg-muted/20" : ""}`}
                    >
                      <td className="px-3 py-2 font-mono text-xs">{row.code}</td>
                      <td className="px-3 py-2 text-xs max-w-[200px] truncate">{row.name}</td>
                      <td className="px-3 py-2 text-end text-xs tabular-nums">
                        {costPrice != null ? formatDisplayUsd(costPrice, 2) : "—"}
                      </td>
                      <td className="px-3 py-2 text-end text-xs tabular-nums">
                        {sellPrice != null ? formatDisplayUsd(sellPrice, 2) : "—"}
                      </td>
                      <td
                        className={`px-3 py-2 text-end text-xs tabular-nums font-semibold ${profit != null && profit > 0 ? "text-success-soft-foreground" : profit != null && profit < 0 ? "text-destructive-soft-foreground" : "text-muted-foreground"}`}
                      >
                        {profit != null ? `${profit < 0 ? "-" : ""}${formatDisplayUsd(Math.abs(profit), 2)}` : "—"}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </MobileCardsTable>
          </div>
        </div>
      ) : (
        <div className="text-center py-8 text-muted-foreground text-sm">
          <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
          None of the codes matched items in the ERP.
        </div>
      )}
    </div>
  );
}

function ConfirmProformaDialog({ model }: { model: ProfitModel }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const summary = model.summary;
  return (
    <Dialog open={model.showConfirmModal} onOpenChange={model.setShowConfirmModal}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Save className="w-5 h-5" /> Confirm Proforma Creation
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Summary label="Items Selected" value={summary.selectedCount} />
            <Summary label="Total Quantity" value={summary.totalQty.toLocaleString()} />
            <Summary label="Total Landing Cost" value={formatDisplayUsd(summary.totalLandingCost, 2)} />
            <Summary
              label="Cost Profit"
              value={`${summary.totalCostProfit < 0 ? "-" : ""}${formatDisplayUsd(Math.abs(summary.totalCostProfit), 2)}`}
              danger={summary.totalCostProfit < 0}
            />
            <Summary label="Losing Items" value={summary.losingCount} danger={summary.losingCount > 0} />
            <Summary label="No PO Price" value={summary.missingPoCount} danger={summary.missingPoCount > 0} />
          </div>
          {summary.losingCount > 0 && (
            <div className="flex gap-2 items-start rounded-lg border border-destructive-soft-border bg-destructive-soft p-2.5 text-sm text-destructive-soft-foreground">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{summary.losingCount} item(s) are cost-losing. Review before confirming.</span>
            </div>
          )}
          <div className="space-y-2">
            <Field label="Proforma Reference">
              <Input
                placeholder="Auto-generated if blank"
                value={model.proformaRef}
                onChange={(event) => model.setProformaRef(event.target.value)}
                data-testid="input-proforma-ref"
              />
            </Field>
            <Field label="Notes (optional)">
              <Input
                placeholder="Any notes..."
                value={model.proformaNotes}
                onChange={(event) => model.setProformaNotes(event.target.value)}
                data-testid="input-proforma-notes"
              />
            </Field>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => model.setShowConfirmModal(false)} disabled={model.isSaving}>
            Cancel
          </Button>
          <Button
            onClick={voidAsync(model.handleSaveProforma)}
            disabled={model.isSaving}
            data-testid="button-confirm-save"
          >
            {model.isSaving ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <Save className="w-4 h-4 me-2" />}
            {model.isSaving ? "Saving..." : "Save Proforma"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value, danger = false }: { label: string; value: string | number; danger?: boolean }) {
  return (
    <div className="rounded-lg border p-2.5 bg-muted/30">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-sm font-semibold ${danger ? "text-destructive-soft-foreground" : ""}`}>{value}</div>
    </div>
  );
}
